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

module.exports = { name };
