// Memberi nama yang dikenal desainer pada sebuah animasi, dari properti yang berubah.

// "translateY(40px)", "matrix(...)", "translate3d(...)" → {x, y, scale, rotate}
function transform(value) {
  const out = { x: 0, y: 0, scale: 1, rotate: 0 };
  for (const [, fn, args] of String(value).matchAll(/([a-zA-Z0-9]+)\(([^)]*)\)/g)) {
    const n = args.split(',').map(parseFloat);
    if (fn === 'matrix') { out.x = n[4]; out.y = n[5]; out.scale = Math.hypot(n[0], n[1]); out.rotate = Math.atan2(n[1], n[0]) * 180 / Math.PI; }
    else if (fn === 'matrix3d') { out.x = n[12]; out.y = n[13]; out.scale = Math.hypot(n[0], n[1]); }
    else if (fn === 'translateX') out.x = n[0];
    else if (fn === 'translateY') out.y = n[0];
    else if (fn === 'translate' || fn === 'translate3d') { out.x = n[0]; out.y = n[1] || 0; }
    else if (fn.startsWith('scale')) out.scale = n[0];
    else if (fn.startsWith('rotate')) out.rotate = n[0];
  }
  return out;
}

function changes(props) {
  const from = { x: 0, y: 0, scale: 1, rotate: 0 };
  const to = { ...from };
  let opacity = 0;
  const other = new Set();
  for (const p of props) {
    if (p.prop === 'transform') { Object.assign(from, transform(p.from)); Object.assign(to, transform(p.to)); }
    else if (p.prop === 'translateX') { from.x = +p.from; to.x = +p.to; }
    else if (p.prop === 'translateY') { from.y = +p.from; to.y = +p.to; }
    else if (p.prop === 'translate') {
      const [a, b] = [p.from, p.to].map((v) => String(v).split(' ').map((s) => parseFloat(s) || 0));
      from.x = a[0]; from.y = a[1] || 0; to.x = b[0]; to.y = b[1] || 0;
    } else if (p.prop === 'scale' || p.prop === 'rotate') {
      from[p.prop] = parseFloat(p.from) || (p.prop === 'scale' ? 1 : 0);
      to[p.prop] = parseFloat(p.to) || (p.prop === 'scale' ? 1 : 0);
    } else if (p.prop === 'opacity') opacity = Math.sign(+p.to - +p.from);
    else other.add(p.prop);
  }
  const moved = (k, min) => Math.abs(to[k] - from[k]) > min;
  return { from, to, opacity, other: [...other], x: moved('x', 1), y: moved('y', 1), scale: moved('scale', 0.01), rotate: moved('rotate', 1) };
}

function name(a) {
  const c = changes(a.props);
  const clip = c.other.some((p) => /clip|mask/i.test(p));
  if (a.iterations === 'infinite') {
    if (c.x) return 'Marquee';
    if (c.rotate) return 'Rotate loop';
    if (c.scale) return 'Pulse';
    return c.opacity ? 'Fade loop' : 'Loop animation';
  }
  if (a.isText && (c.opacity > 0 || c.y || clip)) return 'Text reveal';
  const stagger = a.count > 1 && a.delays.length > 1 ? ' (stagger)' : '';
  let result = 'Transisi';
  if (clip) result = 'Wipe reveal';
  else if (c.opacity > 0) {
    if (c.y) result = c.from.y > c.to.y ? 'Fade up' : 'Fade down';
    else if (c.x) result = c.from.x > c.to.x ? 'Slide in dari kanan' : 'Slide in dari kiri';
    else result = c.scale && c.from.scale < c.to.scale ? 'Zoom in' : 'Fade in';
  } else if (c.opacity < 0) result = 'Fade out';
  else if (c.x || c.y) result = 'Slide';
  else if (c.scale) result = 'Scale';
  else if (c.rotate) result = 'Rotate';
  else if (c.other.some((p) => /color|background/i.test(p))) result = 'Color change';
  else if (c.other.some((p) => /width|height/i.test(p))) result = 'Expand';
  return result + stagger;
}

module.exports = { name };
