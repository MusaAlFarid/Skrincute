figma.showUI(__html__, { width: 340, height: 480 });

figma.clientStorage.getAsync('settings').then((settings) => {
  figma.ui.postMessage({ type: 'settings', settings: settings || {} });
});

const ACCENT = { r: 1, g: 0.29, b: 0.11 };
const INK = { r: 0.1, g: 0.1, b: 0.12 };
const MUTED = { r: 0.42, g: 0.42, b: 0.47 };
const WHITE = { r: 1, g: 1, b: 1 };
const solid = (color) => [{ type: 'SOLID', color }];

function imageRect(name, data, width, height) {
  const image = figma.createImage(figma.base64Decode(data));
  const rect = figma.createRectangle();
  rect.name = name;
  rect.resize(width, height);
  rect.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
  return rect;
}

function text(value, size, color, bold) {
  const node = figma.createText();
  node.fontName = { family: 'Inter', style: bold ? 'Bold' : 'Regular' };
  node.characters = value;
  node.fontSize = size;
  node.fills = solid(color);
  return node;
}

function stack(name, direction, gap, padding) {
  const node = figma.createFrame();
  node.name = name;
  node.layoutMode = direction;
  node.itemSpacing = gap;
  node.paddingTop = node.paddingBottom = node.paddingLeft = node.paddingRight = padding;
  node.primaryAxisSizingMode = 'AUTO';
  node.counterAxisSizingMode = 'AUTO';
  node.fills = [];
  return node;
}

// Lebar tetap, teks turun baris.
function addLine(parent, node, width) {
  parent.appendChild(node);
  node.textAutoResize = 'HEIGHT';
  node.resize(width, node.height);
}

function marker(n) {
  const node = figma.createFrame();
  node.name = `Penanda ${n}`;
  node.resize(28, 28);
  node.cornerRadius = 14;
  node.fills = solid(ACCENT);
  node.strokes = solid(WHITE);
  node.strokeWeight = 2;
  const label = text(String(n), 13, WHITE, true);
  node.appendChild(label);
  label.resize(28, 28);
  label.textAlignHorizontal = 'CENTER';
  label.textAlignVertical = 'CENTER';
  return node;
}

const ms = (value) => `${Math.round(value)} ms`;

function specLines(a) {
  const approx = a.estimated ? '≈ ' : '';
  const delays = a.delays.length === 0 ? '—'
    : a.delays.length === 1 ? ms(a.delays[0])
    : `${ms(a.delays[0])} – ${ms(a.delays[a.delays.length - 1])} (bergiliran)`;
  return [
    `Pemicu: ${a.trigger || '—'}`,
    `Durasi: ${a.duration ? approx + ms(a.duration) : '—'}`,
    `Delay: ${delays}`,
    `Easing: ${approx}${a.easing}`,
    `Pengulangan: ${a.iterations === 'infinite' ? 'terus-menerus' : a.iterations + '×'}`,
    ...a.props.slice(0, 6).map((p) => `${p.prop}: ${p.from || '—'} → ${p.to || '—'}`),
  ].join('\n');
}

const KIND = { scroll: 'Efek scroll', tabs: 'Interaksi', 'css-animation': 'CSS animation', 'css-transition': 'CSS transition', waapi: 'Web Animations', js: 'JavaScript (perkiraan)' };

function card(a) {
  // Tab dan efek scroll: tiap keadaan dibuat besar dan dijejerkan horizontal.
  const wide = a.kind === 'tabs' || a.kind === 'scroll';
  const STATE = 360;
  const WIDTH = wide ? Math.max(388, a.frames.length * (STATE + 12) - 12) : 388;
  const node = stack(`${a.n}. ${a.title}`, 'VERTICAL', 10, 16);
  node.fills = solid(WHITE);
  node.cornerRadius = 12;

  const head = stack('Judul', 'HORIZONTAL', 10, 0);
  head.counterAxisAlignItems = 'CENTER';
  head.appendChild(marker(a.n));
  addLine(head, text(a.title, 15, INK, true), WIDTH - 38);
  node.appendChild(head);

  const count = a.count > 1 ? ` · ${a.count} elemen` : '';
  addLine(node, text([KIND[a.kind] + count, a.selector].filter(Boolean).join('\n'), 11, MUTED), WIDTH);

  if (a.frames.length && wide) {
    const row = stack('Keadaan (horizontal)', 'HORIZONTAL', 12, 0);
    for (const f of a.frames) {
      const column = stack(f.label, 'VERTICAL', 6, 0);
      column.appendChild(imageRect(f.label, f.data, STATE, Math.max(1, f.h * STATE / f.w)));
      addLine(column, text(f.label, 12, INK, true), STATE);
      row.appendChild(column);
    }
    node.appendChild(row);
  } else if (a.frames.length) {
    const row = stack('Frame', 'HORIZONTAL', 8, 0);
    const size = (WIDTH - 16) / 3;
    for (const f of a.frames) {
      const column = stack(f.label, 'VERTICAL', 4, 0);
      const k = Math.min(size / f.w, size / f.h);
      const box = figma.createFrame();
      box.name = 'Bingkai';
      box.resize(size, size);
      box.fills = solid({ r: 0.93, g: 0.93, b: 0.95 });
      box.cornerRadius = 6;
      const image = imageRect(f.label, f.data, Math.max(1, f.w * k), Math.max(1, f.h * k));
      box.appendChild(image);
      image.x = (size - image.width) / 2;
      image.y = (size - image.height) / 2;
      column.appendChild(box);
      column.appendChild(text(f.label, 11, MUTED));
      row.appendChild(column);
    }
    node.appendChild(row);
  }

  const specs = a.kind === 'scroll' ? `Pemicu: ${a.trigger}` : specLines(a);
  addLine(node, text(specs, 12, INK), WIDTH);
  return node;
}

async function build(data) {
  await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
  await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });

  const root = stack(`GerakShot — ${data.title || data.url}`, 'HORIZONTAL', 40, 0);

  const title = (s) => `${String(s.n).padStart(2, '0')} · ${s.name}`;
  if (data.sections.length) {
    const labels = figma.createFrame();
    labels.name = 'Nama section';
    labels.resize(240, data.height);
    labels.fills = [];
    labels.clipsContent = false;
    root.appendChild(labels);
    for (const s of data.sections) {
      const line = figma.createRectangle();
      line.name = 'Batas section';
      line.resize(240, 2);
      line.fills = solid(ACCENT);
      labels.appendChild(line);
      line.y = Math.min(s.y, data.height - 2);
      const label = text(title(s), 16, INK, true);
      addLine(labels, label, 224);
      label.y = Math.min(s.y + 10, data.height - label.height);
    }
  }

  const shot = figma.createFrame();
  shot.name = 'Screenshot';
  shot.resize(data.width, data.height);
  shot.fills = solid(WHITE);
  root.appendChild(shot);
  data.slices.forEach((s, i) => {
    const rect = imageRect(`Bagian ${i + 1}`, s.data, data.width, s.h);
    shot.appendChild(rect);
    rect.y = s.y;
  });

  if (data.animations.length) {
    for (const a of data.animations) {
      const dot = marker(a.n);
      shot.appendChild(dot);
      // Geser sedikit kalau ada penanda lain di titik yang sama.
      const same = data.animations.filter((b) => b.n < a.n && Math.abs(b.rect.x - a.rect.x) < 24 && Math.abs(b.rect.y - a.rect.y) < 24).length;
      dot.x = Math.min(Math.max(a.rect.x - 14 + same * 32, 4), data.width - 32);
      dot.y = Math.min(Math.max(a.rect.y - 14, 4), data.height - 32);
    }
    const panel = stack('Breakdown animasi', 'VERTICAL', 16, 24);
    panel.fills = solid({ r: 0.95, g: 0.95, b: 0.97 });
    panel.cornerRadius = 16;
    panel.appendChild(text(`Breakdown animasi (${data.animations.length})`, 22, INK, true));
    let current = null;
    for (const a of data.animations) {
      const section = data.sections.find((s) => s.n === a.section);
      if (section && a.section !== current) panel.appendChild(text(title(section), 18, INK, true));
      current = a.section;
      panel.appendChild(card(a));
    }
    root.appendChild(panel);
  }

  const center = figma.viewport.center;
  root.x = Math.round(center.x - root.width / 2);
  root.y = Math.round(center.y);
  figma.currentPage.selection = [root];
  figma.viewport.scrollAndZoomIntoView([root]);
}

figma.ui.onmessage = async (message) => {
  if (message.type === 'settings') await figma.clientStorage.setAsync('settings', message.settings);
  if (message.type !== 'build') return;
  try {
    await build(message.data);
    const note = message.data.warnings.join(' ');
    figma.ui.postMessage({ type: 'done', text: `Selesai. ${note}` });
  } catch (error) {
    figma.ui.postMessage({ type: 'error', text: String(error.message || error) });
  }
};
