// Runs the capture engine in a browser started by this server (Playwright).
const path = require('path');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const engine = require('./engine');

const images = {
  decode: (buffer) => PNG.sync.read(buffer),
  encode: ({ width, height, data }) => {
    const png = new PNG({ width, height });
    png.data = Buffer.from(data.buffer, data.byteOffset, data.length);
    return PNG.sync.write(png).toString('base64');
  },
  base64: (buffer) => buffer.toString('base64'),
  // Straight from the PNG header, no decoding.
  size: (buffer) => ({ w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) }),
};

// One running browser per proxy setting, reused between captures and closed after 10 idle minutes.
const browsers = new Map();
const IDLE = 10 * 60 * 1000;

// Two kinds: 'fast' is the bundled Chromium (quick screenshots, no MP4 video);
// 'video' is the installed Chrome or Edge, which plays MP4 but takes ~1 s per screenshot on busy pages.
function getBrowser(proxy, kind = 'fast') {
  const key = (proxy || '') + '|' + kind;
  const known = browsers.get(key);
  if (known) {
    clearTimeout(known.timer);
    return known.ready.then((b) => (b.isConnected() ? b : (browsers.delete(key), getBrowser(proxy, kind))));
  }
  // Use the real graphics card: WebGL-heavy pages run ~8x faster than on the software renderer.
  const gpu = process.platform === 'win32'
    ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
    : ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
  const options = proxy ? { proxy: { server: proxy, bypass: '<-loopback>' } } : {};
  const attempts = [
    ...(kind === 'video' ? [{ ...options, channel: 'chrome', args: gpu }, { ...options, channel: 'msedge', args: gpu }] : []),
    { ...options, args: gpu },
    options,
  ];
  const ready = attempts.reduce((chain, opts) => chain.catch(() => chromium.launch(opts).then((b) => {
    b.engine = opts.channel || 'chromium';
    if (kind === 'video') console.log(`Skrincute: page has video, using ${b.engine === 'chromium' ? 'bundled Chromium (no Chrome or Edge found; MP4 video will not play)' : b.engine}`);
    return b;
  })), Promise.reject());
  browsers.set(key, { ready });
  ready.catch(() => browsers.delete(key));
  return ready;
}

function idleLater(proxy, kind) {
  const key = (proxy || '') + '|' + kind;
  const entry = browsers.get(key);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    browsers.delete(key);
    entry.ready.then((b) => b.close()).catch(() => {});
  }, IDLE);
  entry.timer.unref();
}

async function shutdown() {
  const all = [...browsers.values()];
  browsers.clear();
  for (const entry of all) {
    clearTimeout(entry.timer);
    await entry.ready.then((b) => b.close()).catch(() => {});
  }
}

const capture = (options, { proxy, onProgress, signal } = {}) =>
  engine.captureSizes(options, { onProgress, signal }, (one, progress) => captureOne(one, { proxy, onProgress: progress, signal }));

async function captureOne({ url, width: wanted = 1440, scale: density = 1, animations = true }, { proxy, onProgress, signal }) {
  const stopped = () => new Error('Capture stopped.');
  if (signal && signal.aborted) throw stopped();
  const report = engine.progress(onProgress, signal);
  report(2, 'Starting browser');
  const { width, height, scale } = engine.viewport(wanted, density);
  // Stopping closes the browser at once, so whatever step is running fails right away.
  let context = null;
  const used = new Set();
  const onAbort = () => { if (context) context.close().catch(() => {}); };
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const open = async (kind) => {
    used.add(kind);
    const browser = await getBrowser(proxy, kind);
    if (context) await context.close().catch(() => {});
    context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
    if (signal && signal.aborted) throw stopped();
    await context.addInitScript({ path: path.join(__dirname, 'recorder.js') });
    const page = await context.newPage();
    report(6, 'Opening page');
    const response = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    if (response && response.status() >= 400) throw new Error(`The page responded with status ${response.status()}`);
    await engine.prepare(page, report);
    return { page, browser };
  };
  try {
    let { page } = await open('fast');
    // The bundled Chromium cannot play MP4 (H.264). If the page has video, reopen it in Chrome or Edge.
    if (await page.evaluate(() => !!document.querySelector('video')).catch(() => false)) {
      ({ page } = await open('video'));
    }
    return await engine.run(page, { width, height, scale, animations, report, images });
  } catch (error) {
    throw signal && signal.aborted ? stopped() : error;
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort);
    if (context) await context.close().catch(() => {});
    for (const kind of used) idleLater(proxy, kind);
  }
}

module.exports = { capture, shutdown };
