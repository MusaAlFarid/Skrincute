const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { PNG } = require('pngjs');
const { capture } = require('../capture');
const { startProxy } = require('../proxy');

// Tiruan API Figma, cukup untuk menjalankan plugin/code.js.
function fakeFigma() {
  const node = () => ({
    children: [], x: 0, y: 0, width: 100, height: 100,
    appendChild(child) { this.children.push(child); },
    resize(w, h) {
      assert(w >= 0.01 && h >= 0.01, 'ukuran node tidak valid');
      this.width = w; this.height = h;
    },
  });
  const messages = [];
  const figma = {
    messages,
    showUI() {},
    ui: { postMessage: (m) => messages.push(m) },
    clientStorage: { getAsync: async () => ({}), setAsync: async () => {} },
    createFrame: node, createRectangle: node, createText: node,
    createImage(bytes) {
      const png = PNG.sync.read(Buffer.from(bytes));
      assert(png.width <= 4096 && png.height <= 4096, 'gambar melebihi 4096 px');
      return { hash: 'x' };
    },
    base64Decode: (s) => Buffer.from(s, 'base64'),
    loadFontAsync: async () => {},
    viewport: { center: { x: 0, y: 0 }, scrollAndZoomIntoView() {} },
    currentPage: {},
  };
  return figma;
}

async function main() {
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
  // 5 layar awal + stack 1920 + galeri horizontal (dipendekkan 2700 → 900) + 2 section.
  assert.strictEqual(data.height, 4000 + 1920 + 900 + 800 + 800, 'tinggi halaman');
  const titles = data.animations.map((a) => a.title);
  for (const wanted of ['Fade up', 'Scroll stack card', 'Horizontal scroll', 'Tab switch', 'Text reveal'])
    assert(titles.includes(wanted), 'tidak ada: ' + wanted);
  assert.strictEqual(data.animations.find((a) => a.title === 'Tab switch').frames.length, 2);
  assert.strictEqual(data.animations.find((a) => a.title === 'Text reveal').frames.length, 3, 'frame text reveal');
  const at = (title) => data.sections.find((s) => s.n === data.animations.find((a) => a.title === title).section).name;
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

  const proxy = await startProxy();
  await assert.rejects(capture({ url, width: 1200 }, { proxy: `http://127.0.0.1:${proxy.address().port}` }), 'alamat internal harus ditolak');

  proxy.close();
  server.close();
  console.log('SEMUA TES LULUS');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
