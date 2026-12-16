// Disuntikkan ke halaman sebelum skrip halaman jalan. Merekam animasi CSS/WAAPI dan JavaScript.
(() => {
  if (window.__gs || window.top !== window) return;

  const seen = new WeakSet();
  const live = new Map();   // id -> Animation yang sedang ditahan
  const queue = [];         // animasi CSS/WAAPI baru, menunggu dipotret
  const watch = new Map();  // elemen yang style-nya diubah JavaScript
  const jsDone = [];
  const jsElements = new Map(); // id -> element, for posing
  const posed = new Map();      // element -> original inline style
  const quiet = new WeakSet();  // elements we are changing ourselves
  const hidden = [];
  let nextId = 1;
  const elementIds = new WeakMap();
  const byId = new Map();
  const elementId = (el) => {
    if (!elementIds.has(el)) {
      elementIds.set(el, nextId++);
      byId.set(elementIds.get(el), new WeakRef(el));
    }
    return elementIds.get(el);
  };
  let lastMutation = 0;
  let off = false;

  // Describe an element the way a designer would: "heading", "image", "full-screen overlay".
  const quote = (node) => (node ? (node.innerText || node.textContent || '').trim().replace(/\s+/g, ' ') : '');
  const clip = (s) => (s.length > 40 ? s.slice(0, 38).trimEnd() + '…' : s);
  function who(el) {
    const tag = el.tagName.toLowerCase();
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const heading = el.closest('h1,h2,h3,h4');
    const role = el.getAttribute('role') || '';
    const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase();
    const text = clip(quote(el));
    if (heading && heading !== el) {
      const t = quote(el);
      return { noun: t && !/\s/.test(t) && t.length > 1 ? 'word' : t.length === 1 ? 'letter' : 'line', plural: t.length === 1 ? 'letters' : !/\s/.test(t) ? 'words' : 'lines', context: clip(quote(heading)) };
    }
    if (/^h[1-4]$/.test(tag)) return { noun: 'heading', plural: 'headings', text };
    if (tag === 'img' || tag === 'picture' || (cs.backgroundImage !== 'none' && !text)) return { noun: 'image', plural: 'images' };
    if (tag === 'video') return { noun: 'video', plural: 'videos' };
    if (tag === 'svg' || tag === 'path' || el.closest('svg')) return { noun: 'illustration', plural: 'illustrations' };
    if (tag === 'canvas') return { noun: '3D / canvas graphic', plural: 'canvas graphics' };
    if (tag === 'button' || role === 'button' || /\bbtn|button/.test(cls)) return { noun: 'button', plural: 'buttons', text };
    if (tag === 'a') return { noun: 'link', plural: 'links', text };
    if (tag === 'nav' || tag === 'header') return { noun: 'navigation bar', plural: 'navigation bars' };
    if (tag === 'p' || tag === 'blockquote') return { noun: 'paragraph', plural: 'paragraphs' };
    if (tag === 'li' || tag === 'article' || /card/.test(cls)) return { noun: 'card', plural: 'cards', text: '' };
    if (tag === 'input' || tag === 'form' || tag === 'textarea') return { noun: 'form field', plural: 'form fields' };
    if (/logo/.test(cls) || /logo/.test(el.id)) return { noun: 'logo', plural: 'logos' };
    // A layer stretched over its parent or the screen.
    const parent = el.parentElement && el.parentElement.getBoundingClientRect();
    const covers = /absolute|fixed/.test(cs.position) && parent && r.width >= parent.width * 0.9 && r.height >= parent.height * 0.9;
    if (covers || (r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.8))
      return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.6
        ? { noun: 'full-screen overlay', plural: 'full-screen overlays' } : { noun: 'background layer', plural: 'background layers' };
    if (/track|marquee|ticker|slider|carousel/.test(cls)) return { noun: 'strip', plural: 'strips' };
    if (el.querySelector('h1,h2,h3')) return { noun: 'block', plural: 'blocks', context: clip(quote(el.querySelector('h1,h2,h3'))) };
    if (el.querySelector('img,picture') && !text) return { noun: 'image', plural: 'images' };
    if (text && text.length < 40 && !el.children.length) return { noun: 'text', plural: 'text items', text };
    return { noun: 'element', plural: 'elements' };
  }

  const label = (el, pseudo) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim())
      s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return s + (pseudo || '') + (text ? ` “${text}”` : '');
  };

  const scrollOffset = () => {
    const s = window.__gsScroller;
    return s ? { x: s.scrollLeft, y: s.scrollTop } : { x: window.scrollX, y: window.scrollY };
  };

  const isText = (el) => !!el.textContent.trim() &&
    [...el.querySelectorAll('*')].every((c) => /^(SPAN|EM|STRONG|B|I|BR|A|MARK|SMALL|SUP|SUB)$/.test(c.tagName)) &&
    (!!el.closest('h1,h2,h3,h4,p,blockquote') || parseFloat(getComputedStyle(el).fontSize) >= 24);

  const textInfo = (el) => ({
    isText: isText(el),
    textLength: el.textContent.trim().length,
    hasSpace: /\s/.test(el.textContent.trim()),
    clipped: !!el.parentElement && /hidden|clip/.test(getComputedStyle(el.parentElement).overflowY),
  });

  const isFixed = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (getComputedStyle(node).position === 'fixed') return true;
    }
    return false;
  };
  const pageRect = (el) => {
    const r = el.getBoundingClientRect();
    const o = scrollOffset();
    return { x: r.x + o.x, y: r.y + o.y, w: r.width, h: r.height };
  };

  function collect() {
    for (const a of document.getAnimations()) {
      if (seen.has(a)) continue;
      seen.add(a);
      const effect = a.effect;
      if (off || !effect || !effect.target) continue;
      const timing = effect.getTiming();
      const keys = effect.getKeyframes();
      if (!keys.length) continue;
      const onClock = a.timeline === document.timeline;
      const first = keys[0];
      const last = keys[keys.length - 1];
      const skip = ['offset', 'computedOffset', 'easing', 'composite'];
      const props = [...new Set(keys.flatMap((k) => Object.keys(k)))]
        .filter((k) => !skip.includes(k))
        .map((k) => ({ prop: k, from: String(first[k] ?? ''), to: String(last[k] ?? ''), values: keys.map((f) => String(f[k] ?? '')) }));
      const kind = a.constructor.name === 'CSSAnimation' ? 'css-animation'
        : a.constructor.name === 'CSSTransition' ? 'css-transition' : 'waapi';
      const id = nextId++;
      const item = {
        id,
        el: elementId(effect.target) + (effect.pseudoElement || ''),
        kind,
        name: a.animationName || a.transitionProperty || a.id || '',
        selector: label(effect.target, effect.pseudoElement),
        who: who(effect.target),
        fixed: isFixed(effect.target),
        ...textInfo(effect.target),
        rect: pageRect(effect.target),
        duration: onClock && typeof timing.duration === 'number' ? Math.round(timing.duration) : null,
        delay: onClock ? Math.round(timing.delay) : null,
        easing: first.easing && first.easing !== 'linear' ? first.easing : timing.easing,
        iterations: timing.iterations === Infinity ? 'infinite' : timing.iterations,
        scrollLinked: !onClock,
        estimated: false,
        props,
      };
      if (onClock) {
        a.pause();
        live.set(id, a);
      }
      queue.push(item);
    }
  }

  const read = (el) => {
    const cs = getComputedStyle(el);
    const m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform);
    return {
      opacity: +cs.opacity, x: m.m41, y: m.m42, scale: Math.hypot(m.a, m.b),
      rotate: Math.atan2(m.b, m.a) * 180 / Math.PI,
      blur: parseFloat((/blur\(([\d.]+)px/.exec(cs.filter) || [])[1]) || 0,
      clip: cs.clipPath,
    };
  };

  const differs = (a, b) =>
    Math.abs(a.opacity - b.opacity) > 0.01 || Math.abs(a.x - b.x) > 0.5 ||
    Math.abs(a.y - b.y) > 0.5 || Math.abs(a.scale - b.scale) > 0.005 ||
    Math.abs(a.rotate - b.rotate) > 0.5 || Math.abs(a.blur - b.blur) > 0.2 || a.clip !== b.clip;

  function finalize(el, w, now, looping) {
    watch.delete(el);
    const s = w.samples;
    const duration = w.lastChange - w.start;
    if (duration < 80 || !s.some((p) => differs(p.v, s[0].v))) return;
    const id = nextId++;
    jsElements.set(id, el);
    jsDone.push({
      id,
      el: String(elementId(el)),
      kind: 'js',
      name: '',
      selector: label(el),
      who: who(el),
      fixed: isFixed(el),
      ...textInfo(el),
      rect: pageRect(el),
      start: w.start,
      end: looping ? now : w.lastChange,
      duration,
      looping,
      samples: s.filter((p) => p.t <= w.lastChange + 20).map((p) => ({ t: p.t - w.start, ...p.v })),
    });
  }

  function tick() {
    const now = performance.now();
    if (!off) {
      collect();
      for (const [el, w] of watch) {
        if (!el.isConnected) { watch.delete(el); continue; }
        const v = read(el);
        if (differs(v, w.samples[w.samples.length - 1].v)) w.lastChange = now;
        w.samples.push({ t: now, v });
        if (now - w.lastChange > 200) finalize(el, w, now, false);
        else if (now - w.start > 3500) { finalize(el, w, now, true); w.el = el; loops.add(el); }
      }
    }
    requestAnimationFrame(tick);
  }

  const loops = new WeakSet(); // animasi JS tanpa akhir, tidak direkam ulang

  // While the page is being shot, still notice JS motion on screen so the shot waits for it to end.
  // Something that keeps moving for more than 3 s is a loop and is no longer waited for.
  const movingSince = new WeakMap();
  const settling = (records) => {
    const now = performance.now();
    for (const r of records) {
      const el = r.target;
      if (!(el instanceof Element) || loops.has(el) || quiet.has(el) || el.id === '__gs-shield') continue;
      const box = el.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= innerHeight || box.width * box.height === 0) continue;
      const since = movingSince.get(el);
      if (!since || now - since.last > 500) movingSince.set(el, { first: now, last: now });
      else if (now - since.first > 3000) { loops.add(el); continue; }
      else since.last = now;
      lastMutation = now;
    }
  };

  new MutationObserver((records) => {
    if (off) return settling(records);
    for (const r of records) {
      const el = r.target;
      if (!(el instanceof Element) || loops.has(el) || el === document.documentElement || el === document.body || el.id === '__gs-shield' || quiet.has(el)) continue;
      lastMutation = performance.now();
      if (watch.has(el) || el.getAnimations().length) continue;
      const now = performance.now();
      watch.set(el, { start: now, lastChange: now, samples: [{ t: now, v: read(el) }] });
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });

  requestAnimationFrame(tick);

  const endTime = (a) => a.effect.getComputedTiming().endTime;

  window.__gs = {
    state() {
      collect();
      const now = performance.now();
      return {
        now,
        busy: watch.size > 0 || (lastMutation > 0 && now - lastMutation < 200),
        queued: queue.length,
        loading: [...document.images].some((i) => {
          const r = i.getBoundingClientRect();
          return !i.complete && r.bottom > 0 && r.top < innerHeight;
        }),
      };
    },
    takeCss: () => queue.splice(0),
    // Kalau elemennya di luar layar, geser dulu agar bisa dipotret; kembalikan posisi lamanya.
    reveal(id) {
      const a = live.get(id);
      if (!a || !a.effect || !a.effect.target) return null;
      const el = a.effect.target;
      const r = el.getBoundingClientRect();
      if (r.top >= 0 && r.bottom <= innerHeight) return null;
      const y = (window.__gsScroller || window).scrollTop ?? window.scrollY;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      return y;
    },
    takeJs: () => jsDone.splice(0),
    // Put a JS-animated element back in a recorded state (v = one sample), and return where it is on screen.
    pose(id, v) {
      const el = jsElements.get(id);
      if (!el || !el.isConnected) return null;
      if (!posed.has(el)) posed.set(el, el.getAttribute('style'));
      quiet.add(el);
      const s = el.style;
      s.setProperty('transition', 'none', 'important');
      s.setProperty('animation', 'none', 'important');
      s.setProperty('opacity', String(v.opacity), 'important');
      s.setProperty('transform', `translate(${v.x}px, ${v.y}px) rotate(${v.rotate}deg) scale(${v.scale})`, 'important');
      s.setProperty('filter', v.blur ? `blur(${v.blur}px)` : 'none', 'important');
      if (v.clip) s.setProperty('clip-path', v.clip, 'important');
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    },
    unpose() {
      for (const [el, style] of posed) {
        if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
        setTimeout(() => quiet.delete(el), 100);
      }
      posed.clear();
    },
    // A see-through layer over the page while recording: the hidden mouse cannot trigger hover effects.
    shield(on) {
      let layer = document.getElementById('__gs-shield');
      // A page that scrolls inside a container needs the wheel to reach that container: no layer there.
      if (on && !layer && !window.__gsScroller) {
        layer = document.createElement('div');
        layer.id = '__gs-shield';
        layer.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:transparent;pointer-events:auto';
        document.documentElement.appendChild(layer);
      } else if (!on && layer) layer.remove();
    },
    // Taruh satu animasi di posisi p (0..1); yang lain diselesaikan agar tidak menutupi.
    seek(id, p) {
      const target = live.get(id);
      if (!target || !target.effect || !target.effect.target) return null;
      for (const a of live.values()) {
        if (!a.effect) continue;
        const t = a.effect.getComputedTiming();
        if (a.effect.target === target.effect.target) {
          const dur = Number(t.duration) || 0;
          a.currentTime = t.delay + Math.min(p * dur, Math.max(0, dur - 0.1));
        } else {
          a.currentTime = Number.isFinite(t.endTime) ? Math.max(0, t.endTime - 0.1) : 0;
        }
      }
      const r = target.effect.target.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    },
    release() {
      const waiting = new Set(queue.map((q) => q.id));
      for (const [id, a] of live) {
        if (waiting.has(id)) continue;
        try {
          if (Number.isFinite(endTime(a))) a.finish(); else a.play();
        } catch { /* animation already cancelled by the page */ }
        live.delete(id);
      }
    },
    // Pass kedua: keadaan akhir untuk semua animasi.
    freeze() {
      off = true;
      for (const a of document.getAnimations()) {
        if (a.timeline !== document.timeline || !a.effect) continue;
        try {
          if (Number.isFinite(endTime(a))) a.finish(); else a.pause();
        } catch { /* playbackRate 0 */ }
      }
    },
    // Elemen menempel: header hanya di potongan pertama, footer hanya di potongan terakhir.
    pinned(isFirst, isLast) {
      for (const [el, prop, value, priority] of hidden.splice(0)) el.style.setProperty(prop, value, priority);
      const hide = (el, prop, value) => {
        hidden.push([el, prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
        el.style.setProperty(prop, value, 'important');
      };
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('[data-gs-keep]')) continue;
        const cs = getComputedStyle(el);
        if (cs.position === 'sticky') {
          hide(el, 'position', 'relative');
          for (const side of ['top', 'bottom', 'left', 'right']) hide(el, side, 'auto');
        }
        else if (cs.position === 'fixed') {
          const r = el.getBoundingClientRect();
          if (r.height >= innerHeight * 0.9) continue;
          const atTop = r.top + r.height / 2 < innerHeight / 2;
          if (atTop ? !isFirst : !isLast) hide(el, 'visibility', 'hidden');
        }
      }
    },
    // Images, videos and canvases on screen now (viewport px), and whether they failed to load.
    media() {
      const out = [];
      for (const el of document.querySelectorAll('video, img, canvas')) {
        const r = el.getBoundingClientRect();
        if (r.width < 120 || r.height < 80 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
        if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        // Skip media mostly cut off by a clipping parent: the page itself does not show it there.
        let vis = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.overflow === 'visible' && cs.clipPath === 'none') continue;
          const q = p.getBoundingClientRect();
          vis = { l: Math.max(vis.l, q.left), t: Math.max(vis.t, q.top), r: Math.min(vis.r, q.right), b: Math.min(vis.b, q.bottom) };
          if (vis.r <= vis.l || vis.b <= vis.t) break;
        }
        if (Math.max(0, vis.r - vis.l) * Math.max(0, vis.b - vis.t) < r.width * r.height * 0.5) continue;
        const kind = el.tagName.toLowerCase() === 'img' ? 'image' : el.tagName.toLowerCase();
        const failed = kind === 'video' ? el.readyState < 2 && !el.poster
          : kind === 'image' ? el.complete && el.naturalWidth === 0 && !!el.currentSrc
          : false;
        // Still downloading its first frame (worth waiting a moment for).
        const loading = kind === 'video' && el.readyState < 2 && el.networkState === 2;
        out.push({ kind, failed, loading, x: r.left, y: r.top, w: r.width, h: r.height });
      }
      return out;
    },
    // Videos that play once are shown at their last frame, like every other animation.
    async videosToEnd() {
      const list = [...document.querySelectorAll('video')].filter((v) => {
        const r = v.getBoundingClientRect();
        return r.width >= 120 && r.bottom > 0 && r.top < innerHeight && !v.loop &&
          v.readyState >= 1 && Number.isFinite(v.duration) && v.duration > 0.2 && v.currentTime < v.duration - 0.1;
      });
      await Promise.all(list.map((v) => new Promise((done) => {
        const timer = setTimeout(done, 1500);
        v.addEventListener('seeked', () => { clearTimeout(timer); done(); }, { once: true });
        try { v.pause(); v.currentTime = v.duration - 0.05; } catch { clearTimeout(timer); done(); }
      })));
      return list.length;
    },
    // Gray boxes over media that could not load, so the screenshot never shows an unexplained gap.
    placeholders(list) {
      for (const old of document.querySelectorAll('[data-gs-placeholder]')) old.remove();
      for (const m of list) {
        const box = document.createElement('div');
        box.setAttribute('data-gs-placeholder', '');
        box.textContent = m.kind === 'video' ? 'Video couldn’t load' : 'Image couldn’t load';
        box.style.cssText = `position:fixed;left:${m.x}px;top:${m.y}px;width:${m.w}px;height:${m.h}px;z-index:2147483647;
          display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:#ededed;
          border:2px dashed #9a9a9a;color:#4d4d4d;font:500 16px/1.4 system-ui,sans-serif;pointer-events:none`;
        document.documentElement.appendChild(box);
      }
    },
    // Does the element hold something visible (text, media, a background image)?
    hasContent(ids) {
      return ids.map((id) => {
        const ref = byId.get(parseInt(id, 10));
        const el = ref && ref.deref();
        if (!el || !el.isConnected) return false;
        if (el.matches('img, video, canvas, svg, picture') || el.querySelector('img, video, canvas, svg, picture')) return true;
        if ((el.innerText || '').trim()) return true;
        return getComputedStyle(el).backgroundImage.includes('url(');
      });
    },
  };
})();
