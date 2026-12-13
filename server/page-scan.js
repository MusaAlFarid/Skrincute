// Fungsi yang dijalankan di dalam halaman (lewat page.evaluate); masing-masing harus berdiri sendiri.

function findSections() {
  const docHeight = document.scrollingElement.scrollHeight;
  const blocks = [];
  const usable = (el) => {
    const r = el.getBoundingClientRect();
    const min = /^(HEADER|NAV|FOOTER)$/.test(el.tagName) ? 40 : 80;
    return r.width >= innerWidth * 0.5 && r.height >= min && getComputedStyle(el).position !== 'fixed';
  };
  const walk = (node, depth) => {
    for (const el of node.children) {
      if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName)) continue;
      const inner = [...el.children].filter(usable);
      const wrapper = el.tagName === 'MAIN' || !usable(el) ||
        (el.getBoundingClientRect().height > Math.max(innerHeight * 2, docHeight * 0.6) && inner.length > 1) ||
        (inner.length === 1 && el.tagName === 'DIV');
      if (wrapper && depth < 8) walk(el, depth + 1);
      else if (usable(el)) blocks.push(el);
    }
  };
  walk(document.body, 0);
  // Navbar yang menempel tidak ikut alur halaman.
  for (const el of document.querySelectorAll('header, nav')) {
    const r = el.getBoundingClientRect();
    if (getComputedStyle(el).position === 'fixed' && r.height >= 40 && r.width >= innerWidth * 0.5 && !blocks.some((b) => b.contains(el)))
      blocks.unshift(el);
  }

  const KEYWORDS = [['hero', 'Hero'], ['pricing|harga', 'Pricing'], ['faq', 'FAQ'], ['testimon|review', 'Testimonial'],
    ['feature|fitur', 'Features'], ['about|tentang', 'About'], ['contact|kontak', 'Contact'], ['cta', 'CTA'],
    ['gallery|galeri|portfolio', 'Gallery'], ['blog|news', 'Blog'], ['team', 'Team'], ['footer', 'Footer'], ['navbar|\\bnav\\b', 'Navbar']];
  const short = (s) => s.trim().split('\n')[0].replace(/\s+/g, ' ').slice(0, 48);
  return blocks.slice(0, 30)
    .map((el) => {
      const r = el.getBoundingClientRect();
      const hint = `${el.id} ${typeof el.className === 'string' ? el.className : ''}`.toLowerCase();
      let kind = el.tagName === 'FOOTER' ? 'Footer' : /^(HEADER|NAV)$/.test(el.tagName) && r.height < 200 ? 'Navbar'
        : (KEYWORDS.find(([pattern]) => new RegExp(pattern).test(hint)) || [])[1];
      if (!kind && el.querySelector('h1')) kind = 'Hero';
      const heading = el.querySelector('h1, h2, h3');
      const fallback = el.getAttribute('aria-label') || el.dataset.section || el.id ||
        (typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '');
      let title = short((heading && heading.innerText) || '') || (kind ? '' : short(fallback.replace(/[-_]+/g, ' ')));
      const name = kind && title ? `${kind} — ${title}` : kind || title || 'Section';
      return { name, y: Math.max(0, r.top + scrollY), h: r.height };
    })
    .sort((a, b) => a.y - b.y)
    .map((s, i) => ({ ...s, n: i + 1 }));
}

// Efek yang digerakkan scroll: kartu menumpuk, section yang ditahan, dan geser horizontal.
function findEffects() {
  scrollTo({ top: 0, behavior: 'instant' });
  const effects = [];
  const add = (type, track, items, top, height) => {
    const i = effects.length;
    items.forEach((el) => el.setAttribute('data-gs-fx', i));
    track.setAttribute('data-gs-track', i);
    effects.push({ i, type, top, height, pinHeight: items[0].offsetHeight });
  };
  const box = (el) => el.getBoundingClientRect();

  for (const spacer of document.querySelectorAll('.pin-spacer')) {
    const pin = spacer.firstElementChild;
    if (pin && box(spacer).height > innerHeight * 1.3) add('pin', spacer, [pin], box(spacer).top + scrollY, box(spacer).height);
  }

  const groups = new Map();
  for (const el of document.querySelectorAll('body *')) {
    if (getComputedStyle(el).position !== 'sticky') continue;
    const r = box(el);
    if (r.width < innerWidth * 0.3 || r.height < 150) continue;
    // Pembungkus yang setinggi elemennya dilewati; pembungkus yang tinggi adalah lintasan scroll-nya.
    let parent = el.parentElement;
    if (parent.children.length === 1 && parent.offsetHeight <= el.offsetHeight * 1.2) parent = parent.parentElement;
    if (parent === document.body) continue;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(el);
  }
  for (const [track, items] of groups) {
    const top = box(items[0]).top + scrollY;
    const height = box(track).bottom + scrollY - top;
    const r = box(items[0]);
    if (items.length > 1 && height > innerHeight * 1.2) add('stack', track, items, top, height);
    else if (items.length === 1 && r.width >= innerWidth * 0.5 && r.height >= innerHeight * 0.5 && height - r.height > innerHeight * 0.5)
      add('pin', track, items, top, height);
  }

  for (const el of document.querySelectorAll('body *')) {
    if (el.scrollWidth <= el.clientWidth * 1.3 || el.clientWidth < innerWidth * 0.5 || el.clientHeight < 150) continue;
    if (!/(auto|scroll)/.test(getComputedStyle(el).overflowX)) continue;
    add('swipe', el, [el], box(el).top + scrollY, box(el).height);
  }
  return effects.slice(0, 6);
}

// Posisi tiap elemen di dalam efek, untuk mengetahui apa yang bergerak.
function probeEffect(i) {
  const root = document.querySelector(`[data-gs-fx="${i}"]`);
  return [...root.querySelectorAll('*')].slice(0, 300).map((el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), o: +getComputedStyle(el).opacity };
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
