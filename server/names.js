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
  const has = (pattern) => other.some((p) => pattern.test(p));
  const moves = { x: range('x') > 1, y: range('y') > 1, scale: range('scale') > 0.01, rotate: range('rotate') > 1 || range('flip') > 1 };
  // Bolak-balik: bergerak di tengah, tapi kembali ke titik semula.
  const returns = (k) => range(k) > 0 && Math.abs(delta(k)) < range(k) * 0.1;
  const clip = has(/clip|mask/i);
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
  if (a.isText && (appears || moves.y || clip)) {
    const unit = a.count >= 3 && a.textLength === 1 ? ' by letter' : a.count >= 3 && a.hasSpace === false ? ' by word' : '';
    if (range('blur')) return 'Blur text reveal' + unit;
    return (clip || (a.clipped && moves.y) ? 'Text mask reveal' : 'Text reveal') + unit;
  }

  let result = 'Transition';
  if (clip) result = 'Mask / wipe reveal';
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
  else if (has(/color|background/i)) result = 'Color change';
  return result + stagger;
}

// ---------- One plain-English sentence per animation ----------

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
  return phrase.replace(/^(\S+)/, (w) => (w === 'are' ? 'is' : /(sh|ch|x|s)$/.test(w) ? w + 'es' : w + 's'));
};
const px = (v) => `${Math.round(Math.abs(v))} px`;
const pct = (v) => `${Math.round(v * 100)}%`;

function action(a) {
  const { out } = tracks(a.props || []);
  const first = (k, d) => (out[k] ? out[k][0] : d);
  const last = (k, d) => (out[k] ? out[k][out[k].length - 1] : d);
  const dy = last('y', 0) - first('y', 0);
  const dx = last('x', 0) - first('x', 0);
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
    'Width expand': 'grow wider', 'Color change': 'change color', Transition: 'change',
    Parallax: 'move at a different speed from the page, creating depth',
    'Scroll zoom': 'zoom as you scroll', 'Scroll progress bar': 'fill up to show how far you have scrolled',
    'Scroll fade': 'fade in step with the scroll', 'Scroll mask reveal': 'are revealed by a mask that follows the scroll',
    'Text reveal': `reveal ${unit}, rising and fading in`,
    'Text mask reveal': `slide up ${unit} from behind a mask`,
    'Blur text reveal': `sharpen in ${unit} from a blur`,
  };
  return verbs[title] || 'change';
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

function sentence(a) {
  const plural = a.count > 1;
  if (FIXED[a.title]) return FIXED[a.title];
  if (a.title === 'Tab switch') {
    const t = a.duration ? ` over ${secs(a.duration)}` : '';
    return `Clicking a tab swaps the content panel${t}${a.easing && a.easing !== '—' ? ' ' + easingWords(a.easing) : ''}.`;
  }
  const who = a.who || { noun: 'element', plural: 'elements' };
  const byUnit = /Text|Typewriter/.test(a.title) && who.context;
  let subject;
  if (byUnit) subject = `The heading “${who.context}”`;
  else if (plural) subject = `${a.count} ${who.plural}${who.context ? ` in “${who.context}”` : ''}`;
  else subject = `The ${who.noun}${who.text ? ` “${who.text}”` : who.context ? ` with the heading “${who.context}”` : ''}`;
  const many = plural && !byUnit;

  const parts = [`${subject} ${conjugate(action(a), many)}`];
  const approx = a.estimated ? 'about ' : '';
  if (a.iterations !== 'infinite' && a.duration) parts.push(`over ${approx}${secs(a.duration)}`);
  else if (a.iterations === 'infinite' && a.duration) parts.push(`every ${approx}${secs(a.duration)}`);
  const ease = a.iterations === 'infinite' ? '' : easingWords(a.easing);
  let text = parts.join(' ') + (ease ? ' ' + ease : '');

  const d = (a.delays || []).filter(Number.isFinite);
  if ((plural || byUnit) && d.length > 1) text += `, one after another ${secs(d[1] - d[0])} apart`;
  else if (d.length === 1 && d[0] >= 100) text += `, after a ${secs(d[0])} delay`;

  const trigger = String(a.trigger || '');
  if (a.iterations !== 'infinite') {
    if (/page load/i.test(trigger)) text += ', as soon as the page loads';
    else if (/scrubbed/i.test(trigger)) text += ', following the scroll position';
    else if (/^On scroll/i.test(trigger)) text += many ? ', when they scroll into view' : ', when it scrolls into view';
    else if (/click/i.test(trigger)) text += ', when clicked';
  }
  return text + '.';
}

module.exports = { name, sentence };
