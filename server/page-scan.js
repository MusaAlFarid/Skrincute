// Fungsi yang dijalankan di dalam halaman (lewat page.evaluate); masing-masing harus berdiri sendiri.

function findSections() {
  const scroller = window.__gsScroller;
  const docHeight = scroller ? scroller.scrollHeight : document.scrollingElement.scrollHeight;
  const pageY = (r) => (scroller ? r.top - scroller.getBoundingClientRect().top + scroller.scrollTop : r.top + scrollY);
  const blocks = [];
  // Layers stuck to the screen (navbar, loaders, WebGL backgrounds) are not page sections.
  const floating = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const p = getComputedStyle(node).position;
      if (p === 'fixed' || p === 'absolute') return true;
    }
    return false;
  };
  const empty = (el) => {
    const cs = getComputedStyle(el);
    const painted = cs.backgroundImage !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor);
    return !painted && !el.innerText.trim() && !el.querySelector('img,picture,video,canvas,svg,iframe');
  };
  const usable = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= innerWidth * 0.5 && r.height >= 120 && getComputedStyle(el).display !== 'none' && !floating(el) && !empty(el);
  };
  const walk = (node, depth) => {
    for (const el of node.children) {
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) continue;
      const inner = [...el.children].filter(usable);
      const wrapper = el.tagName === 'MAIN' || !usable(el) ||
        (el.getBoundingClientRect().height > Math.max(innerHeight * 2, docHeight * 0.6) && inner.length > 1) ||
        (inner.length === 1 && el.tagName === 'DIV');
      if (wrapper && depth < 8) walk(el, depth + 1);
      else if (usable(el)) blocks.push(el);
    }
  };
  walk(scroller || document.body, 0);

  const KEYWORDS = [['hero', 'Hero'], ['pricing|harga', 'Pricing'], ['faq', 'FAQ'], ['testimon|review', 'Testimonials'],
    ['feature|fitur', 'Features'], ['about|tentang', 'About'], ['contact|kontak', 'Contact'], ['cta', 'Call to action'],
    ['gallery|galeri|portfolio', 'Gallery'], ['blog|news', 'Blog'], ['team', 'Team'], ['partner|sponsor|logo', 'Partners'],
    ['social|instagram', 'Social'], ['footer', 'Footer']];
  const clean = (text) => text.replace(/\s+/g, ' ').trim();
  const words = (text) => (text.match(/[\p{L}\p{N}]{2,}/gu) || []).length;
  const title = (el) => {
    for (const h of el.querySelectorAll('h1, h2, h3, [role=heading]')) {
      const t = clean(h.innerText || '');
      if (t.length >= 3 && words(t) >= 1) return t.length > 48 ? t.slice(0, 46).trimEnd() + '…' : t;
    }
    return '';
  };
  const kindOf = (el, index) => {
    if (el.tagName === 'FOOTER') return 'Footer';
    const hint = `${el.id} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
    const match = KEYWORDS.find(([pattern]) => new RegExp(pattern).test(hint));
    if (match) return match[1];
    return index === 0 ? 'Hero' : '';
  };

  // Every visible text on the page with its size, to name sections by their most prominent words.
  const fixedUp = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (getComputedStyle(node).position === 'fixed') return true;
    }
    return false;
  };
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = clean(node.nodeValue || '');
    const parent = node.parentElement;
    if (value.length < 2 || !parent || /^(SCRIPT|STYLE|NOSCRIPT|BUTTON|A|LABEL|OPTION)$/.test(parent.tagName)) continue;
    const cs = getComputedStyle(parent);
    if (cs.visibility === 'hidden' || +cs.opacity === 0 || fixedUp(parent)) continue;
    const r = parent.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    texts.push({ y: pageY(r), size: parseFloat(cs.fontSize) || 0, value });
  }
  const prominent = (y0, y1) => {
    const inside = texts.filter((t) => t.y >= y0 && t.y < y1);
    if (!inside.length) return '';
    const max = Math.max(...inside.map((t) => t.size));
    if (max < 18) return '';
    const parts = [];
    for (const t of inside) if (t.size >= max * 0.9 && !parts.includes(t.value)) parts.push(t.value);
    const joined = clean(parts.join(' '));
    if (words(joined) < 1) return '';
    return joined.length > 48 ? joined.slice(0, 46).replace(/\s+\S*$/, '').trimEnd() + '…' : joined;
  };

  const found = [];
  for (const el of blocks) {
    const r = el.getBoundingClientRect();
    const y = Math.max(0, pageY(r));
    const twin = found.find((f) => Math.abs(f.y - y) < 40);
    if (twin) { if (r.height > twin.h) Object.assign(twin, { el, h: r.height }); continue; }
    found.push({ el, y, h: r.height });
  }
  found.sort((a, b) => a.y - b.y);
  // Sections run edge to edge: each ends where the next begins; a big gap becomes a section of its own.
  const sections = [];
  let cursor = 0;
  for (const f of found) {
    if (f.y - cursor > 200) sections.push({ el: null, y: cursor });
    sections.push({ el: f.el, y: f.y });
    cursor = Math.max(cursor, f.y + f.h);
  }
  if (docHeight - cursor > 200) sections.push({ el: null, y: cursor });
  if (!sections.length || sections[0].y > 0) sections.unshift({ el: null, y: 0 });
  return sections.slice(0, 30).map((s, i, all) => {
    const bottom = i + 1 < all.length ? all[i + 1].y : docHeight;
    const kind = s.el ? kindOf(s.el, i) : i === 0 ? 'Hero' : '';
    const t = prominent(s.y, bottom) || (s.el && title(s.el)) || "";
    const name = kind && t ? `${kind} — ${t}` : kind || t || `Section ${i + 1}`;
    return { n: i + 1, name, y: s.y, h: bottom - s.y };
  });
}

// Efek yang digerakkan scroll: kartu menumpuk, section yang ditahan, dan geser horizontal.
function findEffects() {
  scrollTo({ top: 0, behavior: 'instant' });
  const effects = [];
  const add = (type, track, items, top, height) => {
    const i = effects.length;
    items.forEach((el) => el.setAttribute('data-gs-fx', i));
    track.setAttribute('data-gs-track', i);
    effects.push({ i, type, top, height, pinHeight: items[0].offsetHeight, hold: hold(items[0], track, height) });
  };
  const box = (el) => el.getBoundingClientRect();
  const clean = (s) => (s || '').trim().replace(/\s+/g, ' ');
  // Where an element sticks, for how long, and what to call it (used when nothing inside it changes).
  function hold(el, track, height) {
    const cs = getComputedStyle(el);
    // Sticking ends at the inside of the track: its bottom padding is not part of the way.
    const spare = cs.position === 'sticky' ? (parseFloat(getComputedStyle(track).paddingBottom) || 0) + (parseFloat(cs.marginBottom) || 0) : 0;
    const r = box(el);
    const offset = cs.position === 'sticky' && cs.top !== 'auto'
      ? (cs.top.endsWith('%') ? parseFloat(cs.top) / 100 * innerHeight : parseFloat(cs.top)) : 0;
    const heading = [...el.querySelectorAll('h1,h2,h3,h4')].map((h) => clean(h.innerText)).find(Boolean) || '';
    return {
      x: r.x, y: r.top + scrollY, w: r.width, h: r.height, offset: Math.round(offset), length: Math.max(0, Math.round(height - r.height - spare)),
      heading: heading.length > 40 ? heading.slice(0, 38).trimEnd() + '…' : heading,
      wide: r.width >= innerWidth * 0.9,
      words: clean(el.innerText).length,
      media: !!el.querySelector('img,picture,video,canvas,svg') || el.matches('img,picture,video,canvas,svg'),
    };
  }

  for (const spacer of document.querySelectorAll('.pin-spacer')) {
    const pin = spacer.firstElementChild;
    if (pin && box(spacer).height > innerHeight * 1.3) add('pin', spacer, [pin], box(spacer).top + scrollY, box(spacer).height);
  }

  const groups = new Map();
  for (const el of document.querySelectorAll('body *')) {
    if (getComputedStyle(el).position !== 'sticky') continue;
    const r = box(el);
    if (r.width < 150 || r.height < 60) continue;
    if (el.closest('header, nav, [role=navigation], th, thead')) continue;
    // Pembungkus yang setinggi elemennya dilewati; pembungkus yang tinggi adalah lintasan scroll-nya.
    let parent = el.parentElement;
    if (parent.children.length === 1 && parent.offsetHeight <= el.offsetHeight * 1.2) parent = parent.parentElement;
    if (parent === document.body) continue;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(el);
  }
  const docHeight = document.documentElement.scrollHeight;
  for (const [track, all] of groups) {
    const items = all.filter((el) => box(el).width >= innerWidth * 0.3 && box(el).height >= 150);
    const span = (el) => { const top = box(el).top + scrollY; return [top, box(track).bottom + scrollY - top]; };
    if (items.length > 1 && span(items[0])[1] > innerHeight * 1.2) { add('stack', track, items, ...span(items[0])); continue; }
    for (const el of all) {
      const r = box(el);
      const [top, height] = span(el);
      if (all.length === 1 && r.width >= innerWidth * 0.5 && r.height >= innerHeight * 0.5 && height - r.height > innerHeight * 0.5) {
        add('pin', track, [el], top, height);
        continue;
      }
      // Smaller things that stay put while the rest scrolls: a side column, a heading, a picture.
      if (getComputedStyle(el).top === 'auto' || height - r.height < innerHeight * 0.25) continue;
      if (r.height < 150 && height > docHeight * 0.8) continue; // a menu bar that follows the whole page
      if (el.parentElement.closest('[data-gs-fx]')) continue;   // part of a bigger pinned section
      add('sticky', track, [el], top, height);
    }
  }

  for (const el of document.querySelectorAll('body *')) {
    if (el.scrollWidth <= el.clientWidth * 1.3 || el.clientWidth < innerWidth * 0.5 || el.clientHeight < 150) continue;
    if (!/(auto|scroll)/.test(getComputedStyle(el).overflowX)) continue;
    add('swipe', el, [el], box(el).top + scrollY, box(el).height);
  }
  return effects.sort((a, b) => a.top - b.top).slice(0, 14);
}

// Posisi tiap elemen di dalam efek, untuk mengetahui apa yang bergerak.
function probeEffect(i) {
  const root = document.querySelector(`[data-gs-fx="${i}"]`);
  const base = root.getBoundingClientRect();
  const opacity = new Map([[root, 1]]);
  return [...root.querySelectorAll('*')].slice(0, 300).map((el) => {
    const r = el.getBoundingClientRect();
    const o = +getComputedStyle(el).opacity;
    const seen = o * (opacity.get(el.parentElement) ?? 1);
    opacity.set(el, seen);
    // Measured from the pinned element itself, so its own way in and out does not count as movement.
    return { x: Math.round(r.x - base.x), y: Math.round(r.y - base.y), w: Math.round(r.width), h: Math.round(r.height), o, seen };
  });
}

// Section horizontal yang ditahan dipendekkan jadi satu layar supaya screenshot tidak kosong.
function collapse(i) {
  const track = document.querySelector(`[data-gs-track="${i}"]`);
  const pin = document.querySelector(`[data-gs-fx="${i}"]`);
  const before = track.offsetHeight;
  const height = pin.offsetHeight;
  const top = track.getBoundingClientRect().top + scrollY;
  for (const [prop, value] of [['height', height + 'px'], ['min-height', '0'], ['padding-top', '0'], ['padding-bottom', '0']])
    track.style.setProperty(prop, value, 'important');
  return { top, height, removed: before - track.offsetHeight };
}

// Tab dan slider: hal yang berganti saat diklik.
function findTabs() {
  const groups = [];
  const add = (type, box, buttons) => {
    const usable = buttons.filter((b) => b.getClientRects().length &&
      !(b.tagName === 'A' && b.getAttribute('href') && !b.getAttribute('href').startsWith('#'))).slice(0, 6);
    if (usable.length < 2 || groups.length >= 5 || box.hasAttribute('data-gs-tabs')) return;
    const i = groups.length;
    box.setAttribute('data-gs-tabs', i);
    usable.forEach((b, k) => b.setAttribute('data-gs-tab', `${i}-${k}`));
    const r = box.getBoundingClientRect();
    groups.push({
      i, type, y: r.top + scrollY, x: r.left, w: r.width, h: r.height,
      labels: usable.map((b, k) => b.innerText.trim().slice(0, 30) || `Slide ${k + 1}`),
    });
  };
  for (const el of document.querySelectorAll('.w-tabs')) add('tabs', el, [...el.querySelectorAll('.w-tab-link')]);
  for (const list of document.querySelectorAll('[role=tablist]')) {
    if (list.closest('.w-tabs, .w-slider, .swiper')) continue;
    const tabs = [...list.querySelectorAll('[role=tab]')];
    let box = list.parentElement;
    const panel = tabs[0] && document.getElementById(tabs[0].getAttribute('aria-controls'));
    while (panel && box && !box.contains(panel)) box = box.parentElement;
    if (box) add('tabs', box, tabs);
  }
  for (const el of document.querySelectorAll('.w-slider')) add('slider', el, [...el.querySelectorAll('.w-slider-dot')]);
  for (const el of document.querySelectorAll('.swiper')) add('slider', el, [...el.querySelectorAll('.swiper-pagination-bullet')]);
  return groups;
}

module.exports = { findSections, findEffects, probeEffect, collapse, findTabs };
