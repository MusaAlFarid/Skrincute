// Menebak kurva easing animasi JavaScript dari sampel nilainya. Hasilnya selalu "perkiraan".
const CURVES = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
  'expo-out (cubic-bezier 0.16, 1, 0.3, 1)': [0.16, 1, 0.3, 1],
};

function bezier([x1, y1, x2, y2], x) {
  const at = (t, a, b) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid, x1, x2) < x) lo = mid; else hi = mid;
  }
  return at((lo + hi) / 2, y1, y2);
}

const KEYS = { opacity: 0.01, x: 0.5, y: 0.5, scale: 0.005, rotate: 0.5, blur: 0.2 };

// samples: [{t, opacity, x, y, scale}] dengan t dalam ms sejak mulai.
function describe(samples, duration) {
  const first = samples[0];
  const last = samples[samples.length - 1];
  const changed = Object.keys(KEYS).filter((k) => Math.abs(last[k] - first[k]) > KEYS[k]);
  const round = (v) => String(Math.round(v * 100) / 100);
  const names = { opacity: 'opacity', x: 'translateX', y: 'translateY', scale: 'scale', rotate: 'rotate', blur: 'blur' };
  const props = changed.map((k) => ({ prop: names[k], from: round(first[k]), to: round(last[k]) }));
  if (first.clip !== last.clip) props.push({ prop: 'clipPath', from: first.clip, to: last.clip });
  if (!changed.length || !duration || samples.length < 4) return { props, easing: 'unknown' };

  // Properti dengan perubahan paling jelas dipakai untuk mencocokkan kurva.
  const key = changed.sort((a, b) =>
    Math.abs(last[b] - first[b]) / KEYS[b] - Math.abs(last[a] - first[a]) / KEYS[a])[0];
  let best = null;
  for (const [name, curve] of Object.entries(CURVES)) {
    let error = 0;
    for (const s of samples) {
      const t = Math.min(1, Math.max(0, s.t / duration));
      error += ((s[key] - first[key]) / (last[key] - first[key]) - bezier(curve, t)) ** 2;
    }
    error = Math.sqrt(error / samples.length);
    if (!best || error < best.error) best = { name, error };
  }
  return { props, easing: best.error < 0.12 ? best.name : 'custom curve / spring' };
}

module.exports = { describe };
