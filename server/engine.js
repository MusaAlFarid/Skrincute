// The capture engine: records animations and photographs a page. Knows nothing about Playwright or Chrome
// extensions; it works on a "page" (evaluate, screenshot, mouse, locator, …) and a "codec" for images.
// Used by the server (capture.js) and, bundled, by the Chrome extension (see extension/build.js).
const easing = require('./easing');
const naming = require('./names');
const scan = require('./page-scan');

const MAX_IMAGE = 4096;    // batas gambar Figma per sisi
const MAX_HEIGHT = 50000;  // tinggi halaman maksimum (px CSS)
const MAX_ANIMATIONS = 60;
const RECORD_BUDGET = 150000; // ms for the animation-recording scroll

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Set by run(): decode(shot) → { data, width, height }, encode(image) → base64, base64(shot), size(shot) → { w, h }.
let codec = null;
const show = (shot, label = '') => ({ label, data: codec.base64(shot), ...codec.size(shot) });

// Screenshot just one area of the screen (CSS px). Size comes from the PNG header, no decoding.
// The area to photograph for an element across its states: padded, and never smaller than 240 x 140.
function frameBox(rects) {
  let x = Math.min(...rects.map((r) => r.x)) - 8;
  let y = Math.min(...rects.map((r) => r.y)) - 8;
  let w = Math.max(...rects.map((r) => r.x + r.w)) + 8 - x;
  let h = Math.max(...rects.map((r) => r.y + r.h)) + 8 - y;
  if (w < 240) { x -= (240 - w) / 2; w = 240; }
  if (h < 140) { y -= (140 - h) / 2; h = 140; }
  return { x, y, w, h };
}

async function shotOf(page, label, x, y, w, h) {
  const view = page.viewportSize();
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(view.width, x + w);
  const y1 = Math.min(view.height, y + h);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const buffer = await page.screenshot({ clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, timeout: 4000 }).catch(() => null);
  if (!buffer) return null;
  return show(buffer, label);
}

// Wait until the page is still (no style changes, no images loading).
async function settle(page, { max = 5000 } = {}) {
  const until = Date.now() + max;
  await sleep(120);
  while (Date.now() < until) {
    const s = await page.evaluate(() => window.__gs.state());
    if (!s.busy && !s.loading) return;
    await sleep(60);
  }
}

// Halaman yang scroll-nya ada di dalam sebuah container, bukan di window.
const findScroller = () => {
  const root = document.scrollingElement;
  if (root.scrollHeight > innerHeight + 4) return null;
  let best = null;
  for (const el of document.querySelectorAll('body *')) {
    if (el.scrollHeight <= el.clientHeight + 4 || !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
    const area = el.clientWidth * el.clientHeight;
    if (area > innerWidth * innerHeight * 0.4 && (!best || area > best.clientWidth * best.clientHeight)) best = el;
  }
  window.__gsScroller = best;
  if (!best) return null;
  const r = best.getBoundingClientRect();
  return { x: r.x + best.clientLeft, y: r.y + best.clientTop, width: best.clientWidth, height: best.clientHeight };
};

const metrics = () => {
  const s = window.__gsScroller;
  const root = document.scrollingElement;
  return s ? { y: s.scrollTop, total: s.scrollHeight } : { y: window.scrollY, total: Math.max(root.scrollHeight, innerHeight) };
};

const scrollTo = (y) => {
  (window.__gsScroller || window).scrollTo({ top: y, left: 0, behavior: 'instant' });
};

async function record(page, view, scale, warnings, report) {
  const found = [];

  // The same animation on the same element is recorded once (it can replay when the element re-enters the screen).
  const recorded = new Set();
  async function drainCss() {
    const items = await page.evaluate(() => window.__gs.takeCss());
    for (const item of items) {
      const key = [item.el, item.kind, item.name].join('|');
      if (recorded.has(key)) continue;
      recorded.add(key);
      item.frames = [];
      if (!item.scrollLinked && item.duration && found.length < MAX_ANIMATIONS * 3) {
        const steps = [['start', 0], ['middle', 0.5], ['end', 1]];
        const back = await page.evaluate((id) => window.__gs.reveal(id), item.id);
        const rects = [];
        for (const [, p] of steps) rects.push(await page.evaluate(([id, q]) => window.__gs.seek(id, q), [item.id, p]));
        const all = rects.filter(Boolean);
        if (all.length) {
          const { x, y, w, h } = frameBox(all);
          for (const [name, p] of steps) {
            await page.evaluate(([id, q]) => window.__gs.seek(id, q), [item.id, p]);
            const shot = await shotOf(page, name, x, y, w, h);
            if (shot) item.frames.push(shot);
          }
        }
        if (back !== null) await page.evaluate(scrollTo, back);
      }
      found.push(item);
    }
    if (items.length) await page.evaluate(() => window.__gs.release());
  }

  // Photograph a JS-animated element in its start, middle and end states.
  // Returns null when it is off screen right now (it is tried again as the page scrolls).
  async function poseFrames(item) {
    const samples = item.samples;
    const at = (t) => samples.reduce((p, q) => (Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p));
    const steps = [['start', samples[0]], ['middle', at(item.duration / 2)], ['end', samples[samples.length - 1]]];
    const frames = [];
    try {
      const rects = [];
      for (const [, v] of steps) rects.push(await page.evaluate(([id, q]) => window.__gs.pose(id, q), [item.id, v]));
      const all = rects.filter((r) => r && r.w > 0 && r.h > 0);
      if (!all.length) return frames; // hidden element: nothing to photograph
      const { x, y, w, h } = frameBox(all);
      if (y + h < 0 || y > view.height) return null;
      for (const [name, v] of steps) {
        await page.evaluate(([id, q]) => window.__gs.pose(id, q), [item.id, v]);
        const shot = await shotOf(page, name, x, y, w, h);
        if (shot) frames.push(shot);
      }
    } finally {
      await page.evaluate(() => window.__gs.unpose());
    }
    return frames;
  }
  const waiting = []; // JS animations that played off screen

  async function retryWaiting() {
    const top = (await page.evaluate(metrics)).y;
    for (let i = waiting.length - 1; i >= 0; i--) {
      const r = waiting[i].item.rect;
      if (r.y + r.h < top || r.y > top + view.height) continue; // not on screen yet
      const frames = await poseFrames(waiting[i].item);
      if (frames) { waiting[i].entry.frames = frames; waiting.splice(i, 1); }
    }
  }

  async function drainJs() {
    for (const item of await page.evaluate(() => window.__gs.takeJs())) {
      const { props, easing: curve } = easing.describe(item.samples, item.duration);
      const frames = item.samples.length > 1 ? await poseFrames(item) : [];
      found.push({
        ...item,
        samples: undefined,
        duration: Math.round(item.duration / 10) * 10,
        delay: null,
        easing: curve,
        iterations: item.looping ? 'infinite' : 1,
        estimated: true,
        props,
        frames: frames || [],
      });
      if (!frames && waiting.length < 200) waiting.push({ item, entry: found[found.length - 1] });
    }
  }

  // Animasi yang jalan saat halaman dibuka.
  await page.evaluate(() => window.__gs.shield(true));
  await settle(page, { max: 3000 });
  await drainCss();
  await drainJs();
  for (const item of found) item.trigger = 'On page load';

  await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
  const step = Math.round(view.height * 0.75);
  const deadline = Date.now() + RECORD_BUDGET;
  let last = -1;
  for (let i = 0; i < Math.ceil(MAX_HEIGHT / step); i++) {
    if (Date.now() > deadline) {
      warnings.push(`This page is very heavy; animations below the point reached in ${RECORD_BUDGET / 60000} minutes were not recorded.`);
      break;
    }
    const before = found.length;
    await page.mouse.wheel(0, step); // wheel asli: tembus smooth scroll
    await sleep(30);
    await drainCss();
    await settle(page);
    await drainCss();
    await drainJs();
    await retryWaiting();
    const { y, total } = await page.evaluate(metrics);
    report(y / Math.max(1, Math.min(total, MAX_HEIGHT) - view.height), 'Recording animations');
    for (const item of found.slice(before)) item.trigger = `On scroll (≈ ${Math.round(y)} px)`;
    if (Math.abs(y - last) < 2) break;
    last = y;
  }
  for (const w of [...waiting].sort((p, q) => p.item.rect.y - q.item.rect.y)) {
    if (!waiting.includes(w)) continue;
    await page.evaluate(scrollTo, Math.max(0, w.item.rect.y - view.height / 3));
    await sleep(250);
    await retryWaiting();
  }
  await page.evaluate(() => window.__gs.shield(false));
  if (found.length > MAX_ANIMATIONS * 3) warnings.push('Too many animations; some were not captured.');
  return found;
}

// Efek yang mengikuti scroll: potret beberapa posisi, dijejerkan horizontal.
// Without `shots` it only finds out which sections change while pinned, so the screenshot can show their steps.
async function recordEffects(page, view, report, shots = true) {
  const effects = await page.evaluate(scan.findEffects);
  await page.evaluate(() => window.__gs.shield(true)); // no hover effects in the frames
  const results = [];
  for (const [index, fx] of effects.entries()) {
    if (!shots && fx.type !== 'pin') continue;
    report(index / effects.length, shots ? 'Recording scroll effects' : 'Checking pinned sections');
    const frames = [];
    const probes = [];
    if (fx.type === 'swipe') {
      const el = page.locator(`[data-gs-fx="${fx.i}"]`);
      await el.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
      for (const [label, p] of [['start', 0], ['middle', 0.5], ['end', 1]]) {
        await el.evaluate((node, q) => node.scrollTo({ left: (node.scrollWidth - node.clientWidth) * q, behavior: 'instant' }), p);
        await sleep(300);
        await page.evaluate(() => window.__gs.freeze());
        const buffer = await el.screenshot({ timeout: 8000 }).catch(() => null);
        if (buffer) frames.push({ ...show(buffer), label });
      }
      await el.evaluate((node) => node.scrollTo({ left: 0, behavior: 'instant' }));
    } else if (fx.type !== 'sticky') {
      const length = fx.height - view.height;
      if (length <= 0) continue;
      for (const p of [0, 1 / 3, 2 / 3, 1]) {
        await page.evaluate(scrollTo, fx.top + length * p);
        await sleep(shots ? 500 : 300);
        await page.evaluate(() => window.__gs.freeze());
        probes.push(await page.evaluate(scan.probeEffect, fx.i));
        if (!shots) continue;
        const buffer = await page.screenshot({ timeout: 8000 }).catch(() => null);
        if (buffer) frames.push({ ...show(buffer), label: Math.round(p * 100) + '%' });
      }
    }
    // Which parts of the pinned content change? Things nobody can see do not count, and neither does
    // one tiny moving part (a label that follows the cursor): it takes something big, or several parts.
    const spread = (k, key) => {
      const values = probes.map((probe) => probe[k] && probe[k][key]).filter((v) => v !== undefined);
      return Math.max(...values) - Math.min(...values);
    };
    const some = (test) => {
      const parts = (probes[0] || []).map((first, k) => k).filter((k) =>
        probes[0][k].w > 0 && probes.some((probe) => probe[k] && probe[k].seen > 0.05) && test(k));
      return parts.length >= 5 || parts.some((k) => probes[0][k].w * probes[0][k].h >= view.width * view.height * 0.02);
    };
    const varies = (key, min) => some((k) => spread(k, key) > min);
    // Sideways means: moves left or right without changing size or height on the screen.
    const sideways = () => some((k) => spread(k, 'x') > view.width * 0.2 && spread(k, 'w') <= 8 && spread(k, 'y') < view.height * 0.1);
    let title = 'Scroll stack card';
    if (fx.type === 'swipe') title = 'Horizontal swipe';
    else if (sideways()) title = 'Horizontal scroll';
    else if (fx.type === 'pin') {
      const changes = varies('x', 8) || varies('o', 0.2) || varies('w', 8) || varies('y', view.height * 0.3);
      title = !changes ? 'Sticky' : varies('w', 8) ? 'Scroll zoom (pinned)' : varies('o', 0.2) ? 'Scroll fade sequence (pinned)' : 'Pinned scroll';
    }
    if (fx.type === 'sticky') title = 'Sticky';
    if (!shots) { if (title !== 'Sticky') results.push({ fx, title }); continue; }
    const hold = fx.hold;
    if (title === 'Sticky') {
      // Shoot it right where it starts to stick, halfway, and where it lets go.
      frames.length = 0;
      // The page decides where it really lets go: if it already slid away at the end, shorten the length by that much.
      const topAt = async (p) => {
        await page.evaluate(scrollTo, Math.max(0, hold.y - hold.offset + hold.length * p));
        await sleep(150);
        return page.evaluate((i) => document.querySelector(`[data-gs-fx="${i}"]`).getBoundingClientRect().top, fx.i);
      };
      const slid = (await topAt(0.5)) - (await topAt(1));
      if (slid > 4 && slid < hold.length / 2) hold.length = Math.round(hold.length - slid);
      for (const [label, p] of [['start', 0], ['middle', 0.5], ['end', 1]]) {
        await page.evaluate(scrollTo, Math.max(0, hold.y - hold.offset + hold.length * p));
        await sleep(400);
        await page.evaluate(() => window.__gs.freeze());
        const buffer = await page.screenshot({ timeout: 8000 }).catch(() => null);
        if (buffer) frames.push({ ...show(buffer), label });
      }
      results.push({
        fx, title, hold, kind: 'scroll', frames, count: 1, delays: [], props: [], estimated: false,
        selector: '', trigger: 'Scroll position', duration: null, easing: '—', iterations: 1,
        details: [
          ['Sticks at', hold.offset < 0 ? `${-hold.offset} px above the top of the screen` : hold.offset ? `${hold.offset} px from the top` : 'Top of the screen'],
          ['Scroll length', `${hold.length} px`],
        ],
        // The element moves through its whole track; the middle of it tells which section it belongs to.
        middle: fx.top + fx.height / 2,
        rect: { x: hold.x, y: hold.y, w: hold.w, h: Math.min(hold.h, view.height) },
      });
      continue;
    }
    results.push({
      fx, title, kind: 'scroll', frames, count: 1, delays: [], props: [], estimated: false,
      selector: '', trigger: fx.type === 'swipe' ? 'Swipe / drag sideways' : 'Scroll position (scrubbed)',
      duration: null, easing: '—', iterations: 1,
      rect: { x: 0, y: fx.top, w: view.width, h: Math.min(fx.height, view.height) },
    });
  }
  await page.evaluate(() => window.__gs.shield(false));
  return results;
}

// Tab dan slider: klik satu per satu, hasilnya dijejerkan horizontal.
async function recordTabs(page, view, report) {
  const groups = await page.evaluate(scan.findTabs);
  const results = [];
  for (const [index, g] of groups.entries()) {
    report(index / groups.length, 'Recording tabs');
    const frames = [];
    let timing = null;
    for (const [k, label] of g.labels.entries()) {
      const button = page.locator(`[data-gs-tab="${g.i}-${k}"]`);
      const clip = await page.locator(`[data-gs-tabs="${g.i}"]`).evaluate((box) => {
        box.scrollIntoView({ block: 'start', behavior: 'instant' });
        const r = box.getBoundingClientRect();
        const y = Math.max(0, r.top);
        return { x: Math.max(0, r.left), y, width: Math.min(r.width, innerWidth), height: Math.min(r.bottom, innerHeight) - y };
      });
      await button.evaluate((el) => el.click());
      await sleep(80);
      timing ||= await page.evaluate((i) => {
        const box = document.querySelector(`[data-gs-tabs="${i}"]`);
        const a = box.getAnimations({ subtree: true }).find((x) => x.effect && Number(x.effect.getTiming().duration) > 0);
        if (!a) return null;
        const t = a.effect.getTiming();
        const first = a.effect.getKeyframes()[0];
        return { duration: Number(t.duration), easing: first && first.easing !== 'linear' ? first.easing : t.easing };
      }, g.i);
      await sleep(700);
      await page.evaluate(() => window.__gs.freeze());
      const buffer = clip.width > 1 && clip.height > 1 ? await page.screenshot({ clip, timeout: 8000 }).catch(() => null) : null;
      if (buffer) frames.push({ ...show(buffer), label });
    }
    if (frames.length < 2) continue;
    results.push({
      title: g.type === 'tabs' ? 'Tab switch' : 'Slider / carousel', kind: 'tabs', frames, count: 1, delays: [], props: [],
      estimated: false, selector: '', trigger: 'Click', duration: timing && timing.duration,
      easing: timing ? timing.easing : '—', iterations: 1, rect: { x: g.x, y: g.y, w: g.w, h: g.h },
    });
  }
  return results;
}

// More cards than fit: scroll effects and tabs always stay, the rest is shared fairly between sections,
// so a busy first section cannot push out everything at the bottom of the page.
function fairly(list, max) {
  if (list.length <= max) return list;
  const main = (a) => a.kind === 'scroll' || a.kind === 'tabs';
  const keep = new Set(list.filter(main).slice(0, max));
  const queues = new Map();
  for (const a of list) if (!keep.has(a)) queues.set(a.section, [...(queues.get(a.section) || []), a]);
  while (keep.size < max && queues.size) {
    for (const [section, queue] of queues) {
      if (keep.size >= max) break;
      keep.add(queue.shift());
      if (!queue.length) queues.delete(section);
    }
  }
  return list.filter((a) => keep.has(a));
}

const sectionAt = (sections, y) => sections.reduce((found, s) => (s.y <= y ? s.n : found), sections.length ? sections[0].n : 0);

// Animasi yang sama (mis. 6 kartu muncul bergiliran) dijadikan satu kartu.
const isCover = (a) => a.kind === 'js' && a.props.some((p) => p.prop === 'scale' && +p.to < 0.05) &&
  !a.props.some((p) => p.prop === 'opacity');

function dropEchoes(found) {
  const css = found.filter((a) => a.kind !== 'js');
  return found.filter((a) => a.kind !== 'js' || !css.some((c) => c.el === a.el &&
    a.props.every((p) => c.props.some((q) => q.prop === p.prop))));
}

function mergeCovers(found) {
  const near = (a, b) => a.rect.y < b.rect.y + b.rect.h + 40 && b.rect.y < a.rect.y + a.rect.h + 40;
  return found.filter((cover) => {
    if (!isCover(cover)) return true;
    const reveals = (o) => o.props.some((p) => /clip/i.test(p.prop)) || o.isText || !!(o.who && o.who.context) ||
      o.props.some((p) => p.prop === 'opacity' && +p.to > +p.from);
    const partner = found.find((o) => o !== cover && o.kind === 'js' && !isCover(o) && reveals(o) &&
      cover.start < o.end + 150 && o.start < cover.end + 150 && near(o, cover));
    if (!partner) return true;
    partner.cover = true;
    return false;
  });
}

function group(found) {
  // Beberapa properti pada satu elemen (mis. opacity + transform) = satu animasi.
  const merged = new Map();
  for (const a of found) {
    const key = JSON.stringify([a.el, a.kind, a.kind === 'js' ? a.name : '', a.duration, a.delay, a.easing, a.trigger]);
    const m = merged.get(key);
    if (!m) merged.set(key, { ...a, props: [...a.props] });
    else m.props.push(...a.props.filter((p) => !m.props.some((q) => q.prop === p.prop)));
  }
  const map = new Map();
  for (const a of merged.values()) {
    if (a.kind === 'css-transition') a.name = a.props.map((p) => p.prop).sort().join(' + ');
    const js = a.kind === 'js';
    const key = JSON.stringify([a.section, a.isText, a.kind, a.name, js ? Math.round(a.duration / 100) : a.duration,
      js ? '' : a.easing, a.iterations, a.props.map((p) => p.prop).sort(), !!a.cover]);
    const g = map.get(key);
    if (g) {
      if (!g.frames.length) g.frames = a.frames;
      if (g.elements.has(a.el)) continue; // elemen yang sama beranimasi lagi (mis. keluar layar)
      g.elements.add(a.el);
      if (a.delay != null) g.delays.push(a.delay);
    } else {
      map.set(key, { ...a, elements: new Set([a.el]), delays: a.delay != null ? [a.delay] : [] });
    }
  }
  return fairly([...map.values()].sort((a, b) => a.rect.y - b.rect.y), MAX_ANIMATIONS * 2)
    .map((g) => ({
      section: g.section,
      isText: g.isText,
      textLength: g.textLength,
      hasSpace: g.hasSpace,
      clipped: g.clipped,
      scrollLinked: g.scrollLinked,
      cover: !!g.cover,
      fixed: !!g.fixed,
      who: g.who,
      kind: g.kind,
      name: g.name,
      selector: g.selector,
      el: g.el,
      count: g.elements.size,
      rect: g.rect,
      trigger: g.scrollLinked ? 'Scroll position (scrubbed)' : g.trigger,
      duration: g.duration,
      delays: [...new Set(g.delays)].sort((a, b) => a - b),
      easing: g.easing,
      iterations: g.iterations,
      estimated: g.estimated,
      props: g.props,
      frames: g.frames,
    }))
    .map((g) => ({ ...g, title: naming.name(g) }));
}

// Is this area of the stitched screenshot a single flat color? (rect in CSS px)
function isBlank(image, rect, inset = 0.08) {
  const { data, width, height, scale } = image;
  const x0 = Math.max(0, Math.round((rect.x + rect.w * inset) * scale));
  const x1 = Math.min(width - 1, Math.round((rect.x + rect.w * (1 - inset)) * scale));
  const y0 = Math.max(0, Math.round((rect.y + rect.h * inset) * scale));
  const y1 = Math.min(height - 1, Math.round((rect.y + rect.h * (1 - inset)) * scale));
  if (x1 - x0 < 40 || y1 - y0 < 40) return false;
  let lo = 255;
  let hi = 0;
  const step = Math.max(1, Math.round(2 * scale));
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0, k = (y * width + x0) * 4; x <= x1; x += step, k += step * 4) {
      const v = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (hi - lo >= 8) return false;
    }
  }
  return true;
}

// Potret per layar lalu sambung menjadi irisan setinggi maksimal 4096 px.
async function shoot(page, view, inner, scale, warnings, report) {
  await page.evaluate(() => window.__gs.freeze());
  const rows = [];
  const media = new Map(); // page position -> what was there
  let videoWait = 15000; // total time spent waiting for videos, across the whole page
  let done = 0;
  for (let target = 0; ; target += view.height) {
    await page.evaluate(scrollTo, target);
    await settle(page, { max: 2500 });
    await page.evaluate(() => window.__gs.freeze());
    let { y, total } = await page.evaluate(metrics);
    if (total > MAX_HEIGHT) {
      total = MAX_HEIGHT;
      if (!warnings.some((w) => w.startsWith('Page cut off'))) warnings.push(`Page cut off at ${MAX_HEIGHT} px.`);
    }
    const isLast = y + view.height >= total - 1;
    await page.evaluate(([a, b]) => window.__gs.pinned(a, b), [target === 0, isLast]);
    // Give videos that are still downloading a moment to show their first frame (capped for the whole page).
    if (videoWait > 0 && await page.evaluate(() => window.__gs.media().some((m) => m.loading))) {
      const t = Date.now();
      await page.waitForFunction(() => !window.__gs.media().some((m) => m.loading),
        null, { timeout: Math.min(3000, videoWait), polling: 200 }).catch(() => {});
      videoWait -= Date.now() - t;
    }
    await page.evaluate(() => window.__gs.videosToEnd()).catch(() => {});
    const seen = await page.evaluate(() => window.__gs.media());
    await sleep(80);
    // Retry once: a heavy frame (WebGL) can stall the first attempt.
    const options = { ...(inner ? { clip: view } : {}), timeout: 15000 };
    let buffer = await page.screenshot(options).catch(() => sleep(500).then(() => page.screenshot(options)));
    let png = await codec.decode(buffer);
    // Media that failed to load but still shows something (a fallback image behind it) is left alone.
    // Only the ones that come out as an empty area get a gray placeholder, then the screen is shot again.
    const shown = { data: png.data, width: png.width, height: png.height, scale };
    for (const m of seen) if (m.failed && !isBlank(shown, { x: m.x - view.x, y: m.y - view.y, w: m.w, h: m.h })) m.failed = false;
    const failed = seen.filter((m) => m.failed);
    if (failed.length) {
      await page.evaluate((list) => window.__gs.placeholders(list), failed);
      buffer = await page.screenshot(options).catch(() => buffer);
      await page.evaluate(() => window.__gs.placeholders([]));
      png = await codec.decode(buffer);
    }
    const from = Math.max(0, Math.round((done - y) * scale));
    const to = Math.min(png.height, Math.round((total - y) * scale));
    if (to <= from) break;
    // Only the rows kept from this screen count; clip each item to them.
    const keptTop = y + from / scale;
    const keptBottom = y + to / scale;
    for (const m of seen) {
      const top = Math.max(y + m.y - view.y, keptTop);
      const bottom = Math.min(y + m.y - view.y + m.h, keptBottom);
      if (bottom - top < 80) continue;
      const item = { kind: m.kind, failed: m.failed, x: m.x - view.x, y: top, w: m.w, h: bottom - top,
        judge: bottom - top >= Math.min(160, m.h) && bottom - top >= m.h * 0.5 };
      media.set([item.kind, Math.round(item.x / 10), Math.round(item.y / 10), Math.round(item.w / 10)].join('|'), item);
    }
    rows.push(png.data.subarray(from * png.width * 4, to * png.width * 4));
    done = y + to / scale;
    report(done / total, 'Capturing page');
    if (isLast || done >= total) break;
  }
  const data = new Uint8Array(rows.reduce((sum, row) => sum + row.length, 0));
  rows.reduce((at, row) => { data.set(row, at); return at + row.length; }, 0);
  const width = Math.round(view.width * scale);
  const height = data.length / (width * 4);
  const slices = [];
  for (let top = 0; top < height; top += MAX_IMAGE) {
    const h = Math.min(MAX_IMAGE, height - top);
    const png = { width, height: h, data: data.subarray(top * width * 4, (top + h) * width * 4) };
    slices.push({ y: top / scale, h: h / scale, data: await codec.encode(png) });
  }
  const pixels = { data, width, height, scale };
  const items = [...media.values()];
  return {
    slices,
    height: height / scale,
    pixels,
    failed: items.filter((m) => m.failed),
    // Loaded images can be faint on purpose; an empty video or canvas means it did not render.
    blank: items.filter((m) => !m.failed && m.judge && m.kind !== 'image' && isBlank(pixels, m)),
  };
}

// Percentages never go back, even when the page grows while it loads more content.
function progress(onProgress, signal) {
  let percent = 0;
  return (value, text) => {
    if (signal && signal.aborted) throw new Error('Capture stopped.');
    percent = Math.max(percent, Math.round(value));
    onProgress(percent, text);
  };
}

// Right after the page opened: hide scrollbars and wait until a loading screen is gone.
async function prepare(page, report) {
  await page.addStyleTag({ content: '::-webkit-scrollbar{display:none} html{scroll-behavior:auto!important}' }).catch(() => {});
  report(8, 'Waiting for the page to finish loading');
  await page.waitForFunction(() => {
    const covering = [...document.querySelectorAll('[class*="loader" i], [class*="preload" i], [id*="loader" i], [id*="preload" i], [class*="loading" i]')]
      .some((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && r.width * r.height > innerWidth * innerHeight * 0.5;
      });
    return !covering;
  }, null, { timeout: 20000, polling: 250 }).catch(() => {});
  await sleep(500);
}

// Record and photograph an open page. Returns everything the Figma plugin needs.
async function run(page, { width, height, scale, animations, report, images }) {
  codec = images;
  const range = (from, to) => (ratio, text) => report(from + (to - from) * Math.min(1, ratio), text);
  const warnings = [];
  const inner = await page.evaluate(findScroller);
  const view = inner || { x: 0, y: 0, width, height };
  if (inner) warnings.push('This page scrolls inside a container; only that container was captured.');
  report(12, animations ? 'Recording animations' : 'Capturing page');
  let found = animations ? await record(page, view, scale, warnings, range(12, 55)) : [];
  const effects = inner ? [] : await recordEffects(page, view, animations ? range(55, 65) : range(12, 25), animations);
  // Gerak di dalam efek scroll sudah diwakili kartu efeknya.
  found = mergeCovers(dropEchoes(found)).filter((a) => a.kind !== 'js' ||
    !effects.some((e) => e.fx.type !== 'swipe' && e.title !== 'Sticky' && a.rect.y >= e.fx.top && a.rect.y < e.fx.top + e.fx.height));
  const collapsed = [];
  for (const e of effects) {
    // Pinned sections keep pinning while the page is captured, so each screen shows the next step.
    // Something that only sticks is shown once, where it starts; keeping it would repeat it on every screen.
    if (e.fx.type !== 'swipe' && e.title !== 'Scroll stack card' && e.title !== 'Sticky')
      await page.evaluate((i) => document.querySelector(`[data-gs-fx="${i}"]`).setAttribute('data-gs-keep', ''), e.fx.i);
  }
  const image = await shoot(page, view, !!inner, scale, warnings, range(animations ? 65 : 25, 88));

  await page.evaluate(scrollTo, 0);
  const sections = (await page.evaluate(scan.findSections)).filter((s) => s.y < image.height);
  const tabs = animations && !inner ? await recordTabs(page, view, range(88, 95)) : [];

  // Posisi yang diukur sebelum section dipendekkan digeser mengikuti hasil screenshot.
  const shift = (y) => collapsed.reduce((value, c) => {
    if (y <= c.top + c.height) return value;
    return value - Math.min(c.removed, y - c.top - c.height);
  }, y);
  const moved = (a) => {
    const rect = { ...a.rect, y: shift(a.rect.y) };
    return { ...a, rect, section: sectionAt(sections, a.middle ?? rect.y + Math.min(rect.h, view.height) / 2) };
  };
  // Posisi tab diukur setelah dipendekkan, jadi tidak digeser lagi.
  const all = [
    ...group(found.map(moved)),
    ...(animations ? effects : []).map(({ fx, ...e }) => moved(e)),
    ...tabs.map((t) => ({ ...t, section: sectionAt(sections, t.rect.y + Math.min(t.rect.h, view.height) / 2) })),
  ];
  const cards = [];
  for (const a of all) {
    const key = (b) => [b.section, b.title, b.kind === 'js' ? 'js' : 'css', b.iterations,
      (b.who && b.who.context) || Math.round(b.rect.y / 30)].join('|');
    const twin = a.kind !== 'scroll' && a.kind !== 'tabs' && cards.find((b) => b.kind !== 'scroll' && b.kind !== 'tabs' && key(b) === key(a));
    if (!twin) { cards.push(a); continue; }
    twin.count += a.count;
    twin.durationMax = Math.max(twin.durationMax || twin.duration || 0, a.duration || 0);
    twin.duration = Math.min(twin.duration || a.duration, a.duration || twin.duration);
    if (!twin.frames.length) twin.frames = a.frames;
    if (a.rect.y < twin.rect.y) twin.rect = a.rect;
  }
  // D: an animated element that holds something but shows as a flat area in the screenshot.
  const blankIds = cards.filter((a) => a.el && a.rect.w >= 60 && a.rect.h >= 40 && isBlank(image.pixels, a.rect, 0));
  const holds = blankIds.length ? await page.evaluate((ids) => window.__gs.hasContent(ids), blankIds.map((a) => String(a.el))) : [];
  blankIds.forEach((a, i) => { if (holds[i]) a.notVisible = true; });
  const where = (list) => [...new Set(list.map((m) => {
    const s = sections.find((x) => x.n === sectionAt(sections, m.y + m.h / 2));
    return s ? `“${s.name}”` : `at ${Math.round(m.y)} px`;
  }))].join(', ');
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (image.failed.length) {
    const videos = image.failed.filter((m) => m.kind === 'video').length;
    const images = image.failed.length - videos;
    const what = [videos && plural(videos, 'video'), images && plural(images, 'image')].filter(Boolean).join(' and ');
    warnings.push(`${what} couldn’t load and ${image.failed.length === 1 ? 'is' : 'are'} shown as gray boxes: ${where(image.failed)}.`);
  }
  if (image.blank.length) warnings.push(`Some areas look empty in the screenshot: ${where(image.blank)}.`);
  if (cards.length > MAX_ANIMATIONS) warnings.push(`${cards.length - MAX_ANIMATIONS} smaller animations were left out; the breakdown shows ${MAX_ANIMATIONS} cards.`);
  const ordered = fairly(cards.sort((a, b) => a.section - b.section || Math.round(a.rect.y / 40) - Math.round(b.rect.y / 40) || a.rect.x - b.rect.x), MAX_ANIMATIONS)
    .map((a, i) => ({ ...a, n: i + 1, description: naming.sentence(a), interaction: naming.interaction(a) }));
  report(96, 'Sending result');
  return {
    title: await page.title(),
    url: page.url(),
    width: view.width,
    height: image.height,
    scale,
    slices: image.slices,
    sections,
    animations: ordered,
    blank: image.blank.map(({ x, y, w, h }) => ({ x, y, w, h })),
    warnings,
  };
}

// Sizes the page is opened at.
function viewport(width, scale) {
  const s = Number(scale) === 2 ? 2 : 1;
  const w = Math.min(Math.max(Math.round(width) || 1440, 320), MAX_IMAGE / s);
  return { width: w, height: w < 600 ? 844 : w < 1000 ? 1024 : 900, scale: s };
}

// Responsive: the desktop version first (with the animation breakdown, if asked), then tablet and mobile screenshots.
const SIZES = [['Desktop', 1440], ['Tablet', 768], ['Mobile', 390]];

// `one(options, onProgress)` captures a single size. The desktop result carries the others in `responsive`.
async function captureSizes(options, { onProgress = () => {}, signal }, one) {
  if (!options.responsive) return one(options, onProgress);
  const first = options.animations === false ? 34 : 75; // the breakdown takes most of the time
  const ends = [0, first, first + (100 - first) / 2, 100];
  let main = null;
  for (const [i, [label, width]] of SIZES.entries()) {
    const part = (value, text) => onProgress(Math.round(ends[i] + (ends[i + 1] - ends[i]) * value / 100), `${label}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`);
    try {
      const result = await one({ ...options, width, animations: i === 0 && options.animations !== false }, part);
      result.label = label;
      if (!main) { main = result; main.responsive = []; continue; }
      main.responsive.push(result);
      main.warnings.push(...result.warnings.map((w) => `${label}: ${w}`));
    } catch (error) {
      // One smaller size failing does not throw away the rest.
      if (!main || (signal && signal.aborted)) throw error;
      main.warnings.push(`The ${label.toLowerCase()} version couldn’t be captured: ${error.message.split('\n')[0]}`);
    }
  }
  return main;
}

module.exports = { run, prepare, progress, viewport, captureSizes };
