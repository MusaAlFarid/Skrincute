const $ = (id) => document.getElementById(id);
const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const setRadio = (name, value) => {
  const input = document.querySelector(`input[name=${name}][value="${value}"]`);
  if (input) input.checked = true;
};
// Tests open this page in a window of its own and say which tab to capture.
const forced = Number(new URLSearchParams(location.search).get('tab')) || null;

// ---------- notices ----------
function notice(kind, message, list = []) {
  const box = $('notice');
  box.hidden = !message;
  box.className = 'notice ' + kind;
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  box.textContent = message || '';
  if (list.length) {
    const ul = document.createElement('ul');
    for (const item of list) ul.appendChild(Object.assign(document.createElement('li'), { textContent: item }));
    box.appendChild(ul);
  }
}

// ---------- which tab ----------
async function currentTab() {
  const id = forced || ((await chrome.tabs.query({ active: true, currentWindow: true }))[0] || {}).id;
  const target = (await chrome.debugger.getTargets()).find((t) => t.tabId === id && t.type === 'page');
  const url = (target && target.url) || '';
  return { id, url, title: (target && target.title) || url, ok: /^https?:/.test(url) && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(url) };
}

let running = null; // { tabId, controller }

async function showTab() {
  if (running) return;
  const tab = await currentTab();
  $('page-title').textContent = tab.ok ? tab.title : 'This page can’t be captured';
  $('page-url').textContent = tab.ok ? tab.url : 'Open a website (http or https) in this window, then try again.';
  $('go').disabled = !tab.ok;
}
chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (running) $('away').hidden = tabId === running.tabId;
  else showTab();
});
chrome.tabs.onUpdated.addListener((id, change) => { if (change.status === 'complete' || change.title) showTab(); });

// ---------- progress ----------
let started = 0;
let timer = null;
const seconds = (s) => (s >= 90 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);
const tick = () => { $('elapsed').textContent = `${seconds((Date.now() - started) / 1000)} elapsed`; };
function progress(value, step) {
  $('progress').hidden = value === null;
  if (value === null) return;
  $('bar').style.width = value + '%';
  $('percent').textContent = value + '%';
  $('track').setAttribute('aria-valuenow', value);
  if (step) $('step').textContent = step;
  tick();
}
function busy(on) {
  $('go').hidden = on;
  $('stop').hidden = !on;
  $('stop').disabled = false;
  $('away').hidden = true;
  $('options').disabled = on;
  clearInterval(timer);
  if (on) timer = setInterval(tick, 1000);
}

// Responsive captures three fixed sizes, so the viewport choice does not apply then.
const sizes = () => { $('viewport').disabled = $('responsive').checked; };
$('responsive').onchange = sizes;

// ---------- capture ----------
async function capture(tab, settings, signal) {
  progress(1, 'Connecting to the page');
  const recorder = await (await fetch('recorder.js')).text();
  let reason = null;
  let end;
  const ended = new Promise((_, fail) => { end = fail; });
  ended.catch(() => {});
  signal.addEventListener('abort', () => end(new Error('Capture stopped.')));
  const page = await openTab(tab.id, {
    recorder,
    lost: (why) => {
      reason = why === 'canceled_by_user' ? 'Chrome’s “debugging this browser” bar was closed, so the capture stopped.' : 'The page was closed before the capture finished.';
      end(new Error(reason));
    },
  });
  try {
    return await Promise.race([ended, SkrincuteEngine.captureSizes(settings, { onProgress: progress, signal }, async (one, onProgress) => {
      const size = SkrincuteEngine.viewport(one.width, one.scale);
      const report = SkrincuteEngine.progress(onProgress, signal);
      report(6, 'Opening page');
      await page.open(size);
      await SkrincuteEngine.prepare(page, report);
      return SkrincuteEngine.run(page, { ...size, animations: one.animations, report, images });
    })]);
  } catch (error) {
    throw reason ? new Error(reason) : error;
  } finally {
    await page.close();
  }
}

const fileName = (data) => {
  const url = new URL(data.url);
  const name = (url.hostname.replace(/^www\./, '') + url.pathname).replace(/[^a-z0-9.]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${name}-${data.responsive ? 'responsive' : data.width}.skrincute`;
};

let last = null; // the finished file, for "Download again"
function download() {
  const a = document.createElement('a');
  a.href = last.url;
  a.download = last.name;
  a.click();
}
$('again').onclick = download;

$('stop').onclick = () => {
  $('stop').disabled = true;
  $('step').textContent = 'Stopping…';
  running.controller.abort();
};

$('form').onsubmit = async (event) => {
  event.preventDefault();
  if (running) return;
  notice('', '');
  $('done').hidden = true;
  const tab = await currentTab();
  if (!tab.ok) return showTab();
  const settings = { width: radio('width'), scale: radio('scale'), responsive: $('responsive').checked, animations: $('animations').checked };
  chrome.storage.local.set({ settings });
  const controller = new AbortController();
  running = { tabId: tab.id, controller };
  started = Date.now();
  busy(true);
  $('stop').focus();
  try {
    const data = await capture(tab, { ...settings, width: +settings.width }, controller.signal);
    const blob = new Blob([JSON.stringify({ format: 'skrincute', version: 1, data })], { type: 'application/octet-stream' });
    if (last) URL.revokeObjectURL(last.url);
    last = { url: URL.createObjectURL(blob), name: fileName(data) };
    progress(100, 'Done');
    $('file').textContent = `${last.name} · ${(blob.size / 1e6).toFixed(1)} MB`;
    $('done').hidden = false;
    const n = data.animations.length;
    notice('success', `Captured${n ? ` with ${n} animation${n === 1 ? '' : 's'}` : ''}${data.responsive ? `, in ${data.responsive.length + 1} sizes` : ''}. The file is in your Downloads folder.`, data.warnings);
    if (!forced) download();
  } catch (error) {
    progress(null);
    if (controller.signal.aborted) notice('info', 'Capture stopped. No file was saved.');
    else if (/another debugger/i.test(error.message)) notice('error', 'Close DevTools on this page, then try again.');
    else notice('error', error.message);
  } finally {
    running = null;
    busy(false);
    showTab();
    if (!$('done').hidden) $('done').scrollIntoView({ block: 'end' });
  }
};

chrome.storage.local.get('settings').then(({ settings: s }) => {
  if (!s) return;
  setRadio('width', s.width);
  setRadio('scale', s.scale);
  $('animations').checked = s.animations !== false;
  $('responsive').checked = !!s.responsive;
  sizes();
});
showTab();
