// The Chrome extension, end to end: capture a page in a real browser tab, save the file,
// open it in the plugin panel and build the layers. Usage: node test/extension.js [url] [width|responsive] [scale] [off]
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const fakeFigma = require('./fake-figma');

const dir = path.resolve(process.env.EXTENSION || path.join(__dirname, '../../extension')); // or an unpacked store ZIP
const [site, size = '1280', scale = '1', breakdown = 'on'] = process.argv.slice(2);
const responsive = size === 'responsive';
const width = responsive ? '1440' : size;

async function main() {
  for (const [name, text] of Object.entries(require('../../extension/build.js')))
    assert(fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n') === text, `${name} is out of date: run node extension/build.js`);

  const server = http.createServer((req, res) => res.writeHead(200, {
    'Content-Type': 'text/html',
    // Strict pages refuse injected <style> and eval; the capture must still work.
    'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
  }).end(fs.readFileSync(path.join(__dirname, 'page.html'))));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = site || `http://127.0.0.1:${server.address().port}/`;

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'skrincute-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: !process.env.SHOW, viewport: null,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--window-size=1000,700'],
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const tab = context.pages()[0];
    await tab.goto(url);
    await tab.evaluate(() => scrollTo(0, 3000)); // the visitor had scrolled already
    const opened = context.waitForEvent('page');
    await worker.evaluate(async () => {
      const [{ id }] = await chrome.tabs.query({ active: true });
      await chrome.windows.create({ url: `panel.html?tab=${id}`, type: 'popup', width: 380, height: 760 });
    });
    const panel = await opened;
    panel.on('pageerror', (e) => console.log('panel error:', e.message));
    await panel.waitForFunction(() => document.getElementById('page-url').textContent && !document.getElementById('go').disabled);
    const before = await tab.evaluate(() => innerWidth);

    const start = async () => {
      await panel.evaluate(([w, s, on, all]) => { setRadio('width', w); setRadio('scale', s); if (document.getElementById('responsive').checked !== all) document.getElementById('responsive').click(); document.getElementById('animations').checked = on; }, [width, scale, breakdown !== 'off', responsive]);
      assert.strictEqual(await panel.evaluate(() => document.getElementById('viewport').disabled), responsive);
      await panel.click('#go');
    };
    if (!site) {
      // Stop halfway: no file, and the tab works again.
      await start();
      await panel.waitForFunction(() => parseInt(document.getElementById('percent').textContent, 10) >= 12, null, { timeout: 60000 });
      await panel.click('#stop');
      await panel.waitForFunction(() => !running, null, { timeout: 15000 });
      assert.match(await panel.textContent('#notice'), /Capture stopped/);
    }
    const t = Date.now();
    await start();
    await panel.waitForFunction(() => !running, null, { timeout: 900000 });
    if (process.env.OUT) await panel.setViewportSize({ width: 380, height: 760 });
    if (process.env.OUT) await panel.screenshot({ path: path.join(process.env.OUT, 'ext-panel.png') });
    assert(await panel.evaluate(() => !!last), await panel.textContent('#notice'));
    const file = await panel.evaluate(async () => ({ name: last.name, text: await (await fetch(last.url)).text() }));
    const [download] = await Promise.all([panel.waitForEvent('download'), panel.click('#again')]);
    assert.strictEqual(download.suggestedFilename(), file.name, 'download name');
    const { data } = JSON.parse(file.text);
    console.log(`${file.name}: ${((Date.now() - t) / 1000).toFixed(1)} s, ${(file.text.length / 1e6).toFixed(1)} MB, ${data.width} x ${Math.round(data.height)}, warnings:`, data.warnings);
    for (const a of data.animations) console.log(`${a.n}. [s${a.section}] ${a.title} | ${a.interaction.label} | frames ${a.frames.length} | ${a.description}`);
    if (responsive) {
      assert.deepStrictEqual([data, ...data.responsive].map((d) => [d.label, d.width]), [['Desktop', 1440], ['Tablet', 768], ['Mobile', 390]]);
      for (const d of data.responsive) {
        assert.strictEqual(d.animations.length, 0);
        const parts = d.slices.map((s) => PNG.sync.read(Buffer.from(s.data, 'base64')));
        for (const p of parts) assert.strictEqual(p.width, d.width * scale, d.label);
        console.log(`${d.label}: ${d.width} x ${Math.round(d.height)}`);
        if (process.env.OUT) {
          const all = new PNG({ width: parts[0].width, height: parts.reduce((h, p) => h + p.height, 0) });
          Buffer.concat(parts.map((p) => p.data)).copy(all.data);
          fs.writeFileSync(path.join(process.env.OUT, `ext-${d.label}.png`), PNG.sync.write(all));
        }
      }
    } else assert.strictEqual(data.responsive, undefined);
    const slices = data.slices.map((s) => PNG.sync.read(Buffer.from(s.data, 'base64')));
    for (const p of slices) assert(p.width === width * scale && p.height <= 4096, `slice ${p.width} x ${p.height}`);
    const full = Buffer.concat(slices.map((p) => p.data));
    if (process.env.OUT) {
      const all = new PNG({ width: slices[0].width, height: slices.reduce((h, p) => h + p.height, 0) });
      full.copy(all.data);
      fs.writeFileSync(path.join(process.env.OUT, 'ext-full.png'), PNG.sync.write(all));
    }
    await tab.waitForFunction(() => !window.__gs && document.readyState === 'complete', null, { timeout: 10000 }); // clean again
    assert.strictEqual(await tab.evaluate(() => innerWidth), before, 'the tab gets its own size back');

    if (!site && breakdown !== 'off') {
      const k = Number(scale);
      const pixel = (x, y) => { const i = (y * k * width * k + x * k) * 4; return String([...full.subarray(i, i + 3)]); };
      assert.strictEqual(data.height, 14520, 'page height');
      assert.strictEqual(pixel(350, 30), '0,0,255', 'header on top');
      assert.strictEqual(pixel(200, 180), '255,0,0', 'CSS animation finished');
      assert.strictEqual(pixel(200, 1760), '255,0,0', 'transition finished');
      assert.strictEqual(pixel(350, 2560), '0,160,0', 'JS animation finished');
      const titles = data.animations.map((a) => a.title);
      for (const wanted of ['Fade up', 'Slide in from left', 'Scroll stack card', 'Horizontal scroll', 'Tab switch', 'Text reveal', 'Sticky'])
        assert(titles.some((title) => title.startsWith(wanted)), 'missing: ' + wanted);
      assert(data.animations.every((a) => a.frames.length >= 2), 'every card has frames');
    }

    // Open the file in the plugin panel, and let the plugin build the layers.
    const saved = path.join(profile, file.name);
    fs.writeFileSync(saved, file.text);
    const ui = await context.newPage();
    await ui.setViewportSize({ width: 360, height: 600 });
    await ui.goto(pathToFileURL(path.join(__dirname, '../../plugin/ui.html')).href);
    await ui.evaluate(() => addEventListener('message', (e) => { if (e.data.pluginMessage && e.data.pluginMessage.type === 'build') window.built = e.data.pluginMessage.data; }));
    const wrong = path.join(profile, 'wrong.skrincute');
    for (const bad of ['hello', '{"format":"skrincute","version":1,"data":{"width":10}}']) {
      fs.writeFileSync(wrong, bad);
      await ui.setInputFiles('#file', wrong);
      await ui.waitForFunction(() => /not a Skrincute capture/.test(document.getElementById('notice').textContent));
      assert(await ui.evaluate(() => !window.built));
      await ui.evaluate(() => notice('', ''));
    }
    if (process.env.OUT) await ui.screenshot({ path: path.join(process.env.OUT, 'ext-plugin.png') });
    await ui.setInputFiles('#file', saved);
    await ui.waitForFunction(() => window.built, null, { timeout: 60000 });
    const figma = fakeFigma();
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../plugin/code.js'), 'utf8'), { figma, __html__: '' });
    await figma.ui.onmessage({ type: 'build', data: await ui.evaluate(() => window.built) });
    assert.strictEqual(figma.messages.at(-1).type, 'done', figma.messages.at(-1).text);
    const frames = figma.currentPage.selection;
    assert.strictEqual(frames.length, responsive ? 3 : 1, 'one frame per size');
    for (let i = 1; i < frames.length; i++) assert(frames[i].x >= frames[i - 1].x + frames[i - 1].width, 'frames do not overlap');
    console.log(frames.map((f) => f.name).join(' | '));
    console.log('plugin:', figma.messages.at(-1).text);
  } finally {
    await context.close();
    server.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
  console.log('EXTENSION TEST PASSED');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
