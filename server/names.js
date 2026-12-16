// Memberi nama yang dikenal desainer pada sebuah animasi, dari properti yang berubah.

// "translateY(40px)", "matrix(...)", "rotateY(90deg)" → {x, y, scale, rotate, flip}
function transform(value) {
  const out = { x: 0, y: 0, scale: 1, rotate: 0, flip: 0 };
  for (const [, fn, args] of String(value).matchAll(/([a-zA-Z0-9]+)\(([^)]*)\)/g)) {
    const n = args.split(',').map(parseFloat);
    if (fn === 'matrix') { out.x = n[4]; out.y = n[5]; out.scale = Math.hypot(n[0], n[1]); out.rotate = Math.atan2(n[1], n[0]) * 180 / Math.PI; }
    else if (fn === 'matrix3d') { out.x = n[12]; out.y = n[13]; out.scale = Math.hypot(n[0], n[1]); }
    else if (fn === 'translateX') out.x = n[0];
    else if (fn === 'translateY') out.y = n[0];
    else if (fn === 'translate' || fn === 'translate3d') { out.x = n[0]; out.y = n[1] || 0; }
    else if (fn.startsWith('scale')) out.scale = n[0];
    else if (fn === 'rotateX' || fn === 'rotateY') out.flip = n[0];
    else if (fn === 'rotate' || fn === 'rotateZ') out.rotate = n[0];
  }
  return out;
}

const REST = { x: 0, y: 0, scale: 1, rotate: 0, flip: 0, blur: 0, opacity: 1 };

function openness(value) {
  const v = String(value || '').trim();
  if (!v || v === 'none') return 1;
  const pct = (list) => list.map((x) => (/%$/.test(x) ? parseFloat(x) / 100 : /^0(px)?$/.test(x) ? 0 : NaN));
  let m = /^inset\(([^)]*)\)/.exec(v);
  if (m) {
    const parts = m[1].split(/\s+round\s+/)[0].trim().split(/\s+/);
    const [t, r = t, b = t, l = r] = pct(parts);
    if ([t, r, b, l].some((x) => !Number.isFinite(x))) return null;
    return Math.max(0, 1 - t - b) * Math.max(0, 1 - l - r);
  }
  m = /^(ellipse|circle)\(\s*([\d.]+%)\s*([\d.]+%)?/.exec(v);
  if (m) {
    const [a, b = a] = pct([m[2], m[3] || m[2]]);
    return Math.min(1, a) * Math.min(1, b);
  }
  return null;
}

// Nilai tiap ukuran di semua keyframe, supaya gerak bolak-balik ikut terbaca.
function tracks(props) {
  const out = {};
  const other = new Set();
  for (const p of props) {
    const values = p.values || [p.from, p.to];
    const set = (key, list) => { out[key] = list.map((v) => (Number.isFinite(v) ? v : REST[key])); };
    if (p.prop === 'transform') {
      const all = values.map(transform);
      for (const key of ['x', 'y', 'scale', 'rotate', 'flip']) set(key, all.map((t) => t[key]));
    } else if (p.prop === 'translate') {
      set('x', values.map((v) => parseFloat(String(v).split(' ')[0])));
      set('y', values.map((v) => parseFloat(String(v).split(' ')[1])));
    } else if (p.prop === 'translateX') set('x', values.map(Number));
    else if (p.prop === 'translateY') set('y', values.map(Number));
    else if (p.prop === 'scale' || p.prop === 'rotate' || p.prop === 'opacity') set(p.prop, values.map(parseFloat));
    else if (p.prop === 'blur') set('blur', values.map(Number));
    else if (p.prop === 'filter') {
      if (values.some((v) => /blur/.test(v))) set('blur', values.map((v) => parseFloat((/blur\(([\d.]+)/.exec(v) || [])[1])));
      else other.add('filter');
    } else other.add(p.prop);
  }
  return { out, other: [...other] };
}

function name(a) {
  const { out, other } = tracks(a.props);
  const range = (k) => (out[k] ? Math.max(...out[k]) - Math.min(...out[k]) : 0);
  const delta = (k) => (out[k] ? out[k][out[k].length - 1] - out[k][0] : 0);
  const last = (k) => (out[k] ? out[k][out[k].length - 1] : REST[k]);
  const has = (pattern) => other.some((p) => pattern.test(p));
  const moves = { x: range('x') > 1, y: range('y') > 1, scale: range('scale') > 0.01, rotate: range('rotate') > 1 || range('flip') > 1 };
  // Bolak-balik: bergerak di tengah, tapi kembali ke titik semula.
  const returns = (k) => range(k) > 0 && Math.abs(delta(k)) < range(k) * 0.1;
  const clip = has(/clip|mask/i);
  // Does the mask open (reveal) or close (hide)?
  const clipProp = a.props.find((p) => /clip/i.test(p.prop));
  const opened = clipProp ? [openness(clipProp.from), openness(clipProp.to)] : [null, null];
  const hides = opened[0] != null && opened[1] != null && opened[1] < opened[0] - 0.05;
  const overshoot = /cubic-bezier\(\s*[\d.]+\s*,\s*(-?[\d.]+)\s*,\s*[\d.]+\s*,\s*(-?[\d.]+)/.exec(a.easing || '');
  const springy = !!overshoot && (+overshoot[1] > 1.2 || +overshoot[2] > 1.2);
  const stagger = a.count > 1 && a.delays.length > 1 ? ' (stagger)' : '';

  if (a.scrollLinked) {
    if (moves.scale && !moves.y) return has(/width/i) || range('scale') >= 0.9 ? 'Scroll progress bar' : 'Scroll zoom';
    if (moves.x || moves.y) return 'Parallax';
    return clip ? 'Scroll mask reveal' : 'Scroll fade';
  }
  if (a.iterations === 'infinite') {
    if (has(/strokeDash/i)) return 'Line draw loop (SVG)';
    if (has(/backgroundPosition/i)) return 'Shimmer / skeleton';
    if (moves.rotate) return returns('rotate') ? 'Wiggle' : 'Spin';
    if (moves.x && !returns('x')) return 'Marquee';
    if (moves.y) return range('y') > 30 ? 'Bounce' : 'Float';
    if (moves.x) return 'Sway';
    if (moves.scale) return 'Pulse';
    if (range('opacity')) return 'Blink';
    if (has(/borderRadius|^d$/i)) return 'Morph loop';
    return has(/background|color/i) ? 'Gradient / color shift' : 'Loop animation';
  }
  // Sekali jalan tapi kembali ke awal: penarik perhatian.
  if (moves.x && returns('x')) return 'Shake';
  if (moves.y && returns('y')) return 'Bounce';
  if (moves.scale && returns('scale')) return 'Pulse';
  if (moves.rotate && returns('rotate')) return 'Wiggle';

  if (/^steps/.test(a.easing || '') && has(/width/i)) return 'Typewriter';
  const appears = delta('opacity') > 0;
  const textual = a.isText || !!(a.who && a.who.context);
  if (textual && (appears || moves.y || clip || a.cover)) {
    const noun = a.who && a.who.noun;
    const unit = a.count < 2 ? '' : noun === 'letter' || a.textLength === 1 ? ' by letter' : noun === 'word' || a.hasSpace === false ? ' by word' : '';
    if (range('blur')) return 'Blur text reveal' + unit;
    if (a.cover && !appears && !moves.y && !clip) return 'Text wipe reveal' + unit;
    if (hides) return 'Text mask hide' + unit;
    return (clip || (a.clipped && moves.y) ? 'Text mask reveal' : 'Text reveal') + unit;
  }

  const r = a.rect || {};
  if (moves.scale && last('scale') < 0.05 && !range('opacity')) return 'Wipe away';
  if ((r.w < 12 || r.h < 12) && has(/^(width|height)$/i)) return 'Progress indicator';
  if (has(/^offset/i)) return 'Motion path' + stagger;
  let result = 'Transition';
  if (clip) result = hides ? 'Mask / wipe hide' : 'Mask / wipe reveal';
  else if (has(/strokeDash/i)) result = 'Line draw (SVG)';
  else if (range('flip')) result = appears ? 'Flip in' : 'Flip';
  else if (range('blur')) result = delta('blur') < 0 ? 'Blur in' : 'Blur out';
  else if (appears) {
    if (springy && moves.scale) result = 'Pop in';
    else if (moves.rotate) result = 'Rotate in';
    else if (moves.y) result = delta('y') < 0 ? 'Fade up' : 'Fade down';
    else if (moves.x) result = delta('x') < 0 ? 'Slide in from right' : 'Slide in from left';
    else if (moves.scale) result = delta('scale') > 0 ? 'Zoom in' : 'Zoom out';
    else result = 'Fade in';
  } else if (delta('opacity') < 0) result = 'Fade out';
  else if (moves.x || moves.y) result = springy ? 'Spring slide' : 'Slide';
  else if (moves.scale) result = delta('scale') > 0 ? 'Scale up' : 'Scale down';
  else if (moves.rotate) result = 'Rotate';
  else if (has(/boxShadow/i)) result = 'Shadow lift';
  else if (has(/borderRadius|^d$/i)) result = 'Morph';
  else if (has(/height/i)) result = 'Accordion / expand';
  else if (has(/width/i)) result = 'Width expand';
  else if (has(/color|background|^fill$|^stroke$/i)) result = 'Color change';
  return result + stagger;
}

// ---------- One plain-English sentence per animation ----------

const span = (a) => (a.durationMax && a.durationMax - a.duration >= 50 ? `${secs(a.duration).replace(/ s$/, "")}–${secs(a.durationMax)}` : secs(a.duration));
const secs = (ms) => {
  const v = ms / 1000;
  return (v < 10 ? Math.round(v * 100) / 100 : Math.round(v)) + ' s';
};
const EASING = {
  linear: 'at a constant speed', ease: 'with ease', 'ease-in': 'with ease-in',
  'ease-out': 'with ease-out', 'ease-in-out': 'with ease-in-out',
};
const easingWords = (e) => {
  if (!e || /unknown|—/.test(e)) return '';
  if (EASING[e]) return EASING[e];
  if (/^steps/.test(e)) return 'in steps';
  if (/spring/.test(e)) return 'with a springy curve';
  return `with a ${e.replace(/\s*\(cubic-bezier.*\)/, '')} curve`;
};

// "fade in" → "fades in" for a single subject.
const conjugate = (phrase, plural) => {
  if (plural) return phrase;
  return phrase.replace(/^([a-z]+)/i, (w) => (w === 'are' ? 'is' : /(sh|ch|x|s)$/.test(w) ? w + 'es' : w + 's'));
};
const px = (v) => `${Math.round(Math.abs(v))} px`;
const pct = (v) => `${Math.round(v * 100)}%`;

function action(a) {
  const { out } = tracks(a.props || []);
  const first = (k, d) => (out[k] ? out[k][0] : d);
  const last = (k, d) => (out[k] ? out[k][out[k].length - 1] : d);
  const dy = last('y', 0) - first('y', 0);
  const dx = last('x', 0) - first('x', 0);
  const delta = (k) => last(k, 0) - first(k, 0);
  const full = a.title.replace(/ \(stagger\)$/, '');
  const title = full.replace(/ by (letter|word)$/, '');
  const unit = / by letter$/.test(full) ? 'letter by letter' : / by word$/.test(full) ? 'word by word' : 'line by line';
  const verbs = {
    'Fade in': 'fade in from invisible to fully visible',
    'Fade out': 'fade out until invisible',
    'Fade up': `fade in while rising ${px(dy)}`,
    'Fade down': `fade in while dropping ${px(dy)}`,
    'Slide in from left': `slide in ${px(dx)} from the left while fading in`,
    'Slide in from right': `slide in ${px(dx)} from the right while fading in`,
    'Zoom in': `fade in while growing from ${pct(first('scale', 1))} to ${pct(last('scale', 1))}`,
    'Zoom out': `fade in while shrinking from ${pct(first('scale', 1))} to ${pct(last('scale', 1))}`,
    'Blur in': 'come into focus from a blur',
    'Blur out': 'blur out of focus',
    'Pop in': 'pop in, overshooting slightly before settling',
    'Flip in': 'flip into view in 3D',
    Flip: 'flip over in 3D',
    'Rotate in': 'rotate into view while fading in',
    'Mask / wipe reveal': 'are revealed by a moving mask',
    'Mask / wipe hide': 'are hidden by a closing mask',
    'Line draw (SVG)': 'draw its line in from start to end',
    'Line draw loop (SVG)': 'draw its line in a continuous loop',
    Typewriter: 'type out character by character',
    Shake: 'shake side to side', Bounce: 'bounce up and down', Pulse: 'pulse, growing and shrinking',
    Wiggle: 'wiggle back and forth', Spin: 'spin continuously', Marquee: 'scroll sideways in a continuous loop',
    Float: 'float gently up and down', Sway: 'sway gently side to side', Blink: 'blink on and off',
    'Shimmer / skeleton': 'show a shimmer sweeping across, like a loading placeholder',
    'Morph loop': 'morph its shape in a loop', Morph: 'morph into a new shape',
    'Gradient / color shift': 'shift its colors in a loop', 'Loop animation': 'repeat in a loop',
    'Spring slide': `move ${px(Math.hypot(dx, dy))} with a springy bounce`,
    Slide: `move ${px(Math.hypot(dx, dy))}${Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? ' to the right' : ' to the left') : dy > 0 ? ' down' : ' up'}`,
    'Scale up': `grow from ${pct(first('scale', 1))} to ${pct(last('scale', 1))}`,
    'Scale down': `shrink from ${pct(first('scale', 1))} to ${pct(last('scale', 1))}`,
    Rotate: 'rotate', 'Shadow lift': 'lift up with a growing shadow', 'Accordion / expand': 'expand open',
    'Width expand': 'grow wider', 'Color change': 'change color',
    Parallax: 'move at a different speed from the page, creating depth',
    'Scroll zoom': 'zoom as you scroll', 'Scroll progress bar': 'fill up to show how far you have scrolled',
    'Scroll fade': 'fade in step with the scroll', 'Scroll mask reveal': 'are revealed by a mask that follows the scroll',
    'Text reveal': `reveal ${unit}, rising and fading in`,
    'Text mask reveal': Math.abs(dy) < 1 ? `are revealed ${unit} by a moving mask` : `slide up ${unit} from behind a mask`,
    'Text wipe reveal': `are revealed ${unit} as a cover block wipes away`,
    'Text mask hide': `are hidden ${unit} by a closing mask`,
    'Blur text reveal': `sharpen in ${unit} from a blur`,
    'Wipe away': 'shrink away to nothing, uncovering what is underneath',
    'Motion path': `move along a curved path${delta('opacity') > 0 ? ' while fading in' : delta('opacity') < 0 ? ' while fading out' : ''}`,
    'Progress indicator': 'change length to show progress',
  };
  if (verbs[title]) return verbs[title];
  const plain = { opacity: 'opacity', transform: 'position or size', translate: 'position', scale: 'size', rotate: 'rotation',
    filter: 'filter', clipPath: 'visible area', backgroundColor: 'background color', color: 'text color', width: 'width',
    height: 'height', boxShadow: 'shadow', borderRadius: 'corner radius', backgroundPosition: 'background position' };
  const what = [...new Set((a.props || []).map((p) => plain[p.prop] || p.prop.replace(/([A-Z])/g, ' $1').toLowerCase()))];
  return what.length ? `change ${what.slice(0, 3).join(', ').replace(/, ([^,]*)$/, ' and $1')}` : 'animate';
}

const FIXED = {
  'Scroll stack card': 'Cards pin near the top of the screen and stack on top of each other as you scroll.',
  'Horizontal scroll': 'The section pins in place and its content slides sideways as you scroll down.',
  'Horizontal swipe': 'A row of content that you swipe or drag sideways to see more.',
  'Pinned scroll': 'The section pins in place while its content changes as you scroll.',
  'Scroll zoom (pinned)': 'The section pins in place and its content zooms as you scroll.',
  'Scroll fade sequence (pinned)': 'The section pins in place and its content fades from one step to the next as you scroll.',
  'Slider / carousel': 'Clicking the dots or arrows slides to the next item.',
};

// "The block with the heading “Before you buy” stays 80 px from the top of the screen while …"
function sticky({ hold: h }) {
  const what = h.heading ? `The block with the heading “${h.heading}”`
    : h.wide && h.words < 40 ? 'The background' : h.media && h.words < 40 ? 'The image' : 'The block';
  const where = h.offset > 0 ? `${h.offset} px from the top of the screen` : 'in place on the screen';
  return `${what} stays ${where} while the ${h.wide ? 'rest of the section scrolls over it' : 'content beside it scrolls past'}, for about ${h.length} px of scrolling.`;
}

function sentence(a) {
  if (a.title === 'Sticky') return sticky(a);
  const plural = a.count > 1;
  if (FIXED[a.title]) return FIXED[a.title];
  if (a.title === 'Tab switch') {
    const t = a.duration ? ` over ${span(a)}` : '';
    return `Clicking a tab swaps the content panel${t}${a.easing && a.easing !== '—' ? ' ' + easingWords(a.easing) : ''}.`;
  }
  const who = a.who || { noun: 'element', plural: 'elements' };
  const byUnit = /Text|Typewriter/.test(a.title) && who.context;
  let subject;
  if (byUnit) subject = `The heading “${who.context}”`;
  else if (plural) subject = `${a.count} ${who.plural}${who.context ? ` in “${who.context}”` : ''}`;
  else subject = `The ${who.noun}${who.text ? ` “${who.text}”` : who.context ? ` with the heading “${who.context}”` : ''}`;
  const many = plural && !byUnit;

  const parts = [`${subject} ${conjugate(action(a), many)}${a.cover && !/wipe/i.test(a.title) ? ' as a cover block wipes away' : ''}`];
  const approx = a.estimated ? 'about ' : '';
  if (a.iterations !== 'infinite' && a.duration) parts.push(`over ${approx}${span(a)}`);
  else if (a.iterations === 'infinite' && a.duration) parts.push(`every ${approx}${span(a)}`);
  const ease = a.iterations === 'infinite' ? '' : easingWords(a.easing);
  let text = parts.join(' ') + (ease ? ' ' + ease : '');

  const d = (a.delays || []).filter(Number.isFinite);
  if ((plural || byUnit) && d.length > 1) text += `, one after another ${secs(d[1] - d[0])} apart`;
  else if (d.length === 1 && d[0] >= 100) text += `, after a ${secs(d[0])} delay`;

  const trigger = String(a.trigger || '');
  if (a.iterations !== 'infinite') {
    if (/page load/i.test(trigger)) text += ', as soon as the page loads';
    else if (/scrubbed/i.test(trigger)) text += ', following the scroll position';
    else if (/^On scroll/i.test(trigger) && a.fixed) text += ', as the page scrolls past a section';
    else if (/^On scroll/i.test(trigger)) text += many ? ', when they scroll into view' : ', when it scrolls into view';
    else if (/click/i.test(trigger)) text += ', when clicked';
  }
  return text + '.';
}

// ---------- Which interaction plays the animation ----------

const INTERACTIONS = {
  load: ['Page load', 'Plays by itself when the page opens.'],
  reveal: ['Scroll-triggered', 'Plays once when the element scrolls into view.'],
  page: ['Scroll-triggered', 'Part of the fixed navigation; changes when the page scrolls to another section.'],
  scrub: ['Scroll-driven', 'Moves with the scroll position, forward and back.'],
  click: ['Click', 'Plays when the visitor clicks.'],
  drag: ['Drag / swipe', 'Moves when the visitor drags or swipes sideways.'],
  stick: ['Scroll-driven', 'Stays in place while the rest of the page scrolls.'],
  loop: ['Loop', 'Repeats on its own, without any interaction.'],
  auto: ['Automatic', 'Plays by itself; the exact trigger could not be detected.'],
};

function interaction(a) {
  const trigger = String(a.trigger || '');
  let type = 'auto';
  if (a.title === 'Sticky') type = 'stick';
  else if (a.kind === 'tabs' || /click/i.test(trigger)) type = 'click';
  else if (a.title === 'Horizontal swipe' || /swipe|drag/i.test(trigger)) type = 'drag';
  else if (a.kind === 'scroll' || a.scrollLinked || /scrubbed/i.test(trigger)) type = 'scrub';
  else if (a.iterations === 'infinite') type = 'loop';
  else if (/page load/i.test(trigger)) type = 'load';
  else if (/^On scroll/i.test(trigger) && a.fixed) type = 'page';
  else if (/^On scroll/i.test(trigger)) type = 'reveal';
  const [label, explanation] = INTERACTIONS[type];
  return { type, label, explanation };
}

module.exports = { name, sentence, interaction };
