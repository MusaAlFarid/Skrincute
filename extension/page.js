// Drives a real Chrome tab through chrome.debugger, with the few functions the capture engine needs.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Images: a "shot" is the base64 PNG that Chrome returns.
const images = {
  base64: (shot) => shot,
  size(shot) {
    const head = Uint8Array.from(atob(shot.slice(0, 32)), (c) => c.charCodeAt(0));
    const view = new DataView(head.buffer);
    return { w: view.getUint32(16), h: view.getUint32(20) };
  },
  async decode(shot) {
    const blob = await (await fetch('data:image/png;base64,' + shot)).blob();
    const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    bitmap.close();
    return { data, width, height };
  },
  async encode({ width, height, data }) {
    const canvas = new OffscreenCanvas(width, height);
    const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result.slice(reader.result.indexOf(',') + 1));
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(blob);
    });
  },
};

// Opens the debugger on a tab. `lost(reason)` is called when Chrome or the user ends it early.
async function openTab(tabId, { recorder, lost }) {
  const target = { tabId };
  await chrome.debugger.attach(target, '1.3');
  let open = true;

  const onEvent = (source, method) => {
    if (source.tabId !== tabId) return;
    // "Leave this page?" and alert() would freeze the capture.
    if (method === 'Page.javascriptDialogOpening') chrome.debugger.sendCommand(target, 'Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  };
  const onDetach = (source, reason) => {
    if (source.tabId !== tabId || !open) return;
    open = false;
    lost(reason);
  };
  chrome.debugger.onEvent.addListener(onEvent);
  chrome.debugger.onDetach.addListener(onDetach);

  const timed = (promise, ms, what) => {
    let timer;
    return Promise.race([promise, new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`${what} took too long.`)), ms); })])
      .finally(() => clearTimeout(timer));
  };
  const send = (method, params = {}, ms = 30000) => {
    if (!open) return Promise.reject(new Error('The connection to the page was closed.'));
    return timed(chrome.debugger.sendCommand(target, method, params), ms, method);
  };

  const run = async (expression, ms) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, ms);
    if (exceptionDetails) throw new Error((exceptionDetails.exception && exceptionDetails.exception.description || exceptionDetails.text).split('\n')[0]);
    return result.value;
  };
  const literal = (arg) => (arg === undefined ? '' : JSON.stringify(arg));

  let size = { width: 0, height: 0 };
  let prepared = null; // id of the recorder script, once it is installed
  let mouse = { x: 0, y: 0 };
  const page = {
    viewportSize: () => size,
    evaluate: (fn, arg) => run(`(${fn})(${literal(arg)})`),
    async waitForFunction(fn, arg, { timeout = 30000, polling = 100 } = {}) {
      const until = Date.now() + timeout;
      while (Date.now() < until) {
        if (await page.evaluate(fn, arg)) return;
        await sleep(polling);
      }
      throw new Error('Timed out');
    },
    // Not a <style> tag: pages with a strict security policy refuse those.
    addStyleTag: ({ content }) => page.evaluate((css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }, content),
    title: () => page.evaluate(() => document.title),
    url: () => page.address,
    async screenshot({ clip, timeout = 30000 } = {}) {
      const params = { format: 'png' };
      if (clip) {
        // The clip is measured from the top of the page, not of the screen.
        const at = await page.evaluate(() => ({ x: visualViewport.pageLeft, y: visualViewport.pageTop }));
        params.clip = { x: clip.x + at.x, y: clip.y + at.y, width: clip.width, height: clip.height, scale: 1 };
      }
      return (await send('Page.captureScreenshot', params, timeout)).data;
    },
    mouse: {
      async move(x, y) {
        mouse = { x, y };
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      },
      wheel: (deltaX, deltaY) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...mouse, deltaX, deltaY }),
    },
    locator: (selector) => ({
      evaluate: (fn, arg) => run(`(${fn})(document.querySelector(${JSON.stringify(selector)})${arg === undefined ? '' : ', ' + literal(arg)})`),
      async screenshot(options) {
        const r = await page.locator(selector).evaluate((el) => {
          const b = el.getBoundingClientRect();
          const x = Math.max(0, b.left);
          const y = Math.max(0, b.top);
          return { x, y, width: Math.min(innerWidth, b.right) - x, height: Math.min(innerHeight, b.bottom) - y };
        });
        return page.screenshot({ ...options, clip: r });
      },
    }),
    // Reload at the chosen size, with the recorder in place before the page's own scripts run.
    async open({ width, height, scale }) {
      size = { width, height };
      if (!prepared) {
        await send('Page.enable');
        await send('Emulation.setFocusEmulationEnabled', { enabled: true });
        prepared = (await send('Page.addScriptToEvaluateOnNewDocument', { source: recorder })).identifier;
      }
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      // Start at the top, not at the place the visitor had scrolled to.
      await page.evaluate(() => { window.__gsOld = true; history.scrollRestoration = 'manual'; scrollTo({ top: 0, behavior: 'instant' }); });
      await send('Page.reload');
      // Ask the page itself: a "loaded" event could still belong to an earlier load. The marker is gone on the new one.
      const until = Date.now() + 30000;
      const ready = () => run("!window.__gsOld && !!window.__gs && document.readyState === 'complete'", 2000).catch(() => false);
      while (!(await ready())) {
        if (!open) throw new Error('The connection to the page was closed.');
        if (Date.now() > until) throw new Error('The page took too long to load. Try again.');
        await sleep(100);
      }
      page.address = await page.evaluate(() => location.href);
    },
    // Give the tab back the way it was: normal size, and reloaded because the capture changed the page.
    async close() {
      chrome.debugger.onEvent.removeListener(onEvent);
      if (open) {
        await send('Emulation.clearDeviceMetricsOverride', {}, 3000).catch(() => {});
        await page.evaluate(() => { history.scrollRestoration = 'auto'; scrollTo({ top: 0, behavior: 'instant' }); }).catch(() => {});
        // The visitor's own page must load without the recorder.
        if (prepared) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: prepared }, 3000).catch(() => {});
        await send('Page.reload', {}, 3000).catch(() => {});
        open = false;
        await chrome.debugger.detach(target).catch(() => {});
      }
      chrome.debugger.onDetach.removeListener(onDetach);
    },
  };
  return page;
}
