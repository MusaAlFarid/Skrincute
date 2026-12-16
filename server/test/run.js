const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { PNG } = require('pngjs');
const { capture, shutdown } = require('../capture');
const { startProxy } = require('../proxy');
const naming = require('../names');
const fakeFigma = require('./fake-figma');

function testNames() {
  const base = { props: [], delays: [], count: 1, iterations: 1, easing: 'ease' };
  const p = (prop, ...values) => ({ prop, from: values[0], to: values[values.length - 1], values });
  const cases = [
    ['Fade up', { props: [p('opacity', '0', '1'), p('transform', 'translateY(40px)', 'none')] }],
    ['Blur in', { props: [p('filter', 'blur(12px)', 'blur(0px)'), p('opacity', '0', '1')] }],
    ['Pop in', { easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', props: [p('transform', 'scale(0.8)', 'none'), p('opacity', '0', '1')] }],
    ['Flip in', { props: [p('transform', 'rotateY(90deg)', 'none'), p('opacity', '0', '1')] }],
    ['Mask / wipe reveal', { props: [p('clipPath', 'inset(0 100% 0 0)', 'inset(0 0 0 0)')] }],
    ['Float', { iterations: 'infinite', props: [p('transform', 'translateY(0px)', 'translateY(-12px)', 'translateY(0px)')] }],
    ['Shake', { props: [p('transform', 'translateX(0px)', 'translateX(-8px)', 'translateX(8px)', 'translateX(0px)')] }],
    ['Bounce', { iterations: 'infinite', props: [p('transform', 'translateY(0px)', 'translateY(-60px)', 'translateY(0px)')] }],
    ['Pulse', { iterations: 'infinite', props: [p('transform', 'scale(1)', 'scale(1.1)', 'scale(1)')] }],
    ['Spin', { iterations: 'infinite', props: [p('transform', 'rotate(0deg)', 'rotate(360deg)')] }],
    ['Marquee', { iterations: 'infinite', props: [p('transform', 'none', 'translateX(-50%)')] }],
    ['Shimmer / skeleton', { iterations: 'infinite', props: [p('backgroundPosition', '-200% 0', '200% 0')] }],
    ['Line draw (SVG)', { props: [p('strokeDashoffset', '300', '0')] }],
    ['Typewriter', { easing: 'steps(20, end)', props: [p('width', '0px', '300px')] }],
    ['Accordion / expand', { props: [p('height', '0px', '200px')] }],
    ['Text mask reveal by letter', { isText: true, textLength: 1, clipped: true, count: 8, props: [p('transform', 'translateY(100%)', 'none')] }],
    ['Parallax', { scrollLinked: true, props: [p('transform', 'translateY(0px)', 'translateY(-200px)')] }],
  ];
  for (const [wanted, a] of cases) assert.strictEqual(naming.name({ ...base, ...a }), wanted);
}

async function main() {
  testNames();
  const html = fs.readFileSync(path.join(__dirname, 'page.html'));
  const server = http.createServer((req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end(html));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`;

  const steps = [];
  const data = await capture({ url, width: 1200 }, { onProgress: (p) => steps.push(p) });
  assert(steps.length > 8 && steps.every((p, i) => p >= (steps[i - 1] || 0) && p <= 100), 'progress naik terus');
  console.log('progress', steps.join(' '));
  console.log(JSON.stringify(data.animations.map((a) => ({ ...a, frames: a.frames.map((f) => `${f.label} ${f.w}x${f.h}`) })), null, 1));
  console.log('tinggi', data.height, 'irisan', data.slices.length, data.warnings);

  const slices = data.slices.map((s) => PNG.sync.read(Buffer.from(s.data, 'base64')));
  const full = Buffer.concat(slices.map((p) => p.data));
  if (process.env.OUT) {
    const all = new PNG({ width: data.width, height: data.height });
    full.copy(all.data);
    fs.writeFileSync(process.env.OUT, PNG.sync.write(all));
  }
  const pixel = (x, y) => [...full.subarray((y * data.width + x) * 4, (y * data.width + x) * 4 + 3)];

  console.log(data.sections.map((s) => `${s.n} ${s.name} @${Math.round(s.y)}`).join(' | '));
  console.log(data.animations.map((a) => `${a.n}. [s${a.section}] ${a.title} (${a.kind}, ${a.frames.length} frame, ${a.count}x)`).join('\n'));
  // 5 screens + stack 1920 + pinned horizontal gallery 2700 + 2 sections.
  assert.strictEqual(data.height, 4000 + 1920 + 2700 + 800 + 1600 + 2700 + 800, 'tinggi halaman');
  assert(!JSON.stringify(data.animations).includes('undefined'), 'no undefined');
  assert(data.animations.every((a) => /^[A-Z0-9].*\.$/.test(a.description) && !/div\.|span\./.test(a.description)), 'description');
  console.log(data.animations.map((a) => a.description).join('\n'));
  for (const a of data.animations) assert(a.interaction && a.interaction.label && a.description, 'interaction for ' + a.title);
  console.log(data.animations.map((a) => `${a.title} → ${a.interaction.label}`).join(' | '));
  const titles = data.animations.map((a) => a.title);
  for (const wanted of ['Fade up', 'Scroll stack card', 'Horizontal scroll', 'Tab switch', 'Text reveal'])
    assert(titles.some((title) => title.startsWith(wanted)), 'tidak ada: ' + wanted);
  assert.strictEqual(data.animations.find((a) => a.title === 'Tab switch').frames.length, 2);
  assert.strictEqual(data.animations.find((a) => a.title.startsWith('Text reveal')).frames.length, 3, 'frame text reveal');
  const at = (title) => data.sections.find((s) => s.n === data.animations.find((a) => a.title.startsWith(title)).section).name;
  assert(at('Horizontal scroll').startsWith('Gallery'), 'section horizontal');
  assert(at('Tab switch').includes('Fitur utama'), 'section tab');
  assert(at('Text reveal').includes('Halo'), 'section text reveal');
  assert(data.sections.length >= 9 && data.sections.some((s) => s.name.includes('Fitur utama')), 'nama section');
  assert.deepStrictEqual(pixel(600, 30), [0, 0, 255], 'header ada di atas');
  let headers = 0;
  for (let y = 1; y < data.height; y++) {
    const isBlue = (row) => String(pixel(600, row)) === '0,0,255';
    if (isBlue(y) && !isBlue(y - 1)) headers++;
  }
  assert.strictEqual(headers, 0, 'header tidak boleh berulang');
  assert.deepStrictEqual(pixel(200, 180), [255, 0, 0], 'fade selesai');
  assert.deepStrictEqual(pixel(200, 1760), [255, 0, 0], 'elemen transition tidak bolong');
  assert.deepStrictEqual(pixel(400, 2560), [0, 160, 0], 'animasi JS selesai');
  assert.deepStrictEqual(pixel(600, 3900), [250, 200, 0], 'bagian akhir ada');
  // No empty screens inside the pinned gallery: each one shows a panel (light blue or its dark border).
  for (const y of [5920 + 450, 5920 + 1350, 5920 + 2250]) {
    const c = pixel(600, y);
    assert(String(c) !== '255,255,255', 'gallery screen empty at ' + y);
  }

  // Things that only stick get their own card, and appear once in the screenshot.
  const stuck = data.animations.filter((a) => a.title === 'Sticky');
  assert.deepStrictEqual(stuck.map((a) => [a.details[0][1], a.details[1][1], a.frames.length]),
    [['80 px from the top', '1400 px', 3], ['Top of the screen', '1800 px', 3]], 'sticky cards');
  assert(stuck[0].description.includes('Pertanyaan umum') && stuck[1].description.startsWith('The background'), 'sticky sentences');
  const seenAt = (x, color) => { let n = 0; for (let y = 1; y < data.height; y++) if (String(pixel(x, y)) === color && String(pixel(x, y - 1)) !== color) n++; return n; };
  assert.strictEqual(seenAt(250, '120,0,120'), 1, 'sticky column appears once');
  assert.strictEqual(seenAt(600, '255,120,0'), 1, 'sticky canvas appears once');

  const css = data.animations.find((a) => a.name === 'fadeUp');
  assert(css && css.duration === 600 && css.easing === 'ease-out' && css.frames.length === 3, 'CSS animation terbaca');
  const transition = data.animations.find((a) => a.kind === 'css-transition');
  assert(transition && transition.duration === 800 && transition.easing === 'ease-in-out', 'CSS transition terbaca');
  const js = data.animations.find((a) => a.kind === 'js');
  assert(js && js.estimated && Math.abs(js.duration - 700) <= 100 && js.easing === 'linear' && js.frames.length === 3, 'animasi JS terbaca');

  const figma = fakeFigma();
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../plugin/code.js'), 'utf8'), { figma, __html__: '' });
  await figma.ui.onmessage({ type: 'build', data });
  assert.strictEqual(figma.messages.at(-1).type, 'done', figma.messages.at(-1).text);

  // Responsive: three sizes in one result, progress keeps rising, and one frame per size.
  const walked = [];
  const trio = await capture({ url, responsive: true, animations: false }, { onProgress: (p) => walked.push(p) });
  assert(walked.every((p, i) => p >= (walked[i - 1] || 0) && p <= 100), 'responsive progress');
  assert.deepStrictEqual([trio, ...trio.responsive].map((d) => [d.label, d.width]), [['Desktop', 1440], ['Tablet', 768], ['Mobile', 390]]);
  await figma.ui.onmessage({ type: 'build', data: trio });
  assert.strictEqual(figma.messages.at(-1).text, 'Screenshot added to canvas, in 3 sizes.');
  assert.deepStrictEqual([...figma.currentPage.selection].map((f) => f.name.split(' — ').pop()), ['Desktop 1440', 'Tablet 768', 'Mobile 390']);

  // Stopping a capture halfway ends it quickly with a clear message.
  const controller = new AbortController();
  const begun = Date.now();
  const stoppedRun = capture({ url, width: 1200 }, {
    signal: controller.signal,
    onProgress: (p) => { if (p >= 12) controller.abort(); },
  });
  await assert.rejects(stoppedRun, /Capture stopped/);
  assert(Date.now() - begun < 15000, 'stop is quick');

  const proxy = await startProxy();
  await assert.rejects(capture({ url, width: 1200 }, { proxy: `http://127.0.0.1:${proxy.address().port}` }), 'alamat internal harus ditolak');

  proxy.close();
  await shutdown();
  server.close();
  console.log('SEMUA TES LULUS');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
