const assert = require('assert');
const { PNG } = require('pngjs');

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

module.exports = fakeFigma;
