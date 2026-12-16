figma.showUI(__html__, { width: 360, height: 600, themeColors: true, title: 'Skrincute' });

figma.clientStorage.getAsync('settings').then((settings) => {
  figma.ui.postMessage({ type: 'settings', settings: settings || {} });
});

// Design tokens for everything drawn on the canvas.
const COLOR = {
  accent: { r: 0.039, g: 0.427, b: 0.761 }, // #0A6DC2, white text 5.3:1
  ink: { r: 0.1, g: 0.1, b: 0.1 },          // #1A1A1A, 16:1 on white
  muted: { r: 0.4, g: 0.4, b: 0.4 },        // #666666, 5.7:1 on white
  line: { r: 0.9, g: 0.9, b: 0.9 },
  surface: { r: 0.96, g: 0.96, b: 0.96 },   // #F5F5F5
  white: { r: 1, g: 1, b: 1 },
  tag: { r: 0.9, g: 0.96, b: 1 },          // #E5F4FF
  tagInk: { r: 0, g: 0.39, b: 0.7 },       // #0063B3, 6.3:1 on the tag
  warnBg: { r: 1, g: 0.957, b: 0.898 },     // #FFF4E5
  warnInk: { r: 0.541, g: 0.294, b: 0 },    // #8A4B00, 6.9:1 on warnBg
  warnLine: { r: 0.851, g: 0.467, b: 0.024 }, // #D97706, 3.2:1 on white
};
const FONT = { regular: 'Regular', medium: 'Medium', bold: 'Semi Bold' };
const CARD = 400;   // width of a normal card
const KEY = 120;    // width of the name column in the spec table
const STATE = 320;  // width of one state in a horizontal row
const solid = (color) => [{ type: 'SOLID', color }];

// The server can be older or newer than the plugin: fill every field so nothing reads "undefined".
function clean(a, i) {
  const str = (v, fallback) => (v === undefined || v === null || v === '' || v === 'undefined' ? fallback : String(v));
  return {
    n: Number.isFinite(a.n) ? a.n : i + 1,
    title: str(a.title, str(a.name, 'Animation')),
    wide: a.kind === 'tabs' || a.kind === 'scroll',
    scroll: a.kind === 'scroll',
    description: str(a.description, 'This element animates; the exact effect could not be described.'),
    interaction: a.interaction && a.interaction.label
      ? a.interaction
      : { label: 'Animation', explanation: 'Open the specs below for the details.' },
    count: Number(a.count) || 1,
    section: a.section,
    rect: a.rect || { x: 0, y: 0, w: 0, h: 0 },
    trigger: str(a.trigger, '—'),
    duration: Number(a.duration) || 0,
    durationMax: Number(a.durationMax) || 0,
    delays: Array.isArray(a.delays) ? a.delays.filter(Number.isFinite) : [],
    easing: str(a.easing, '—'),
    iterations: a.iterations === 'infinite' ? 'Infinite' : `${Number(a.iterations) || 1}×`,
    estimated: !!a.estimated,
    notVisible: !!a.notVisible,
    details: (Array.isArray(a.details) ? a.details : []).filter((d) => Array.isArray(d) && d[0] && d[1]).map((d) => [String(d[0]), String(d[1])]),
    props: (a.props || []).filter((p) => p && p.prop),
    frames: (a.frames || []).filter((f) => f && f.data && f.w > 0 && f.h > 0)
      .map((f, k) => ({ ...f, label: str(f.label, `State ${k + 1}`) })),
  };
}

function imageRect(name, data, width, height) {
  const image = figma.createImage(figma.base64Decode(data));
  const rect = figma.createRectangle();
  rect.name = name;
  rect.resize(Math.max(1, width), Math.max(1, height));
  rect.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
  return rect;
}

function text(value, size, color, weight = 'regular', lineHeight) {
  const node = figma.createText();
  node.fontName = { family: 'Inter', style: FONT[weight] };
  node.characters = value;
  node.fontSize = size;
  node.fills = solid(color);
  if (lineHeight) node.lineHeight = { value: lineHeight, unit: 'PIXELS' };
  return node;
}

function stack(name, direction, gap, padding = 0) {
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

// Fixed width, wrapping text.
function addText(parent, node, width) {
  parent.appendChild(node);
  node.textAutoResize = 'HEIGHT';
  node.resize(width, node.height);
  return node;
}

function marker(n) {
  const node = stack(`Marker ${n}`, 'HORIZONTAL', 0);
  node.resize(28, 28);
  node.primaryAxisSizingMode = 'FIXED';
  node.counterAxisSizingMode = 'FIXED';
  node.primaryAxisAlignItems = 'CENTER';
  node.counterAxisAlignItems = 'CENTER';
  node.cornerRadius = 14;
  node.fills = solid(COLOR.accent);
  node.strokes = solid(COLOR.white);
  node.strokeWeight = 2;
  node.appendChild(text(String(n), 12, COLOR.white, 'bold'));
  return node;
}

const ms = (value) => `${Math.round(value)} ms`;

function specs(a) {
  const approx = a.estimated ? '≈ ' : '';
  const rows = [['Interaction', a.interaction.label], ['Trigger', a.trigger]];
  if (a.scroll) return rows.concat(a.details);
  const delays = a.delays.length === 0 ? '—'
    : a.delays.length === 1 ? ms(a.delays[0])
    : `${ms(a.delays[0])} → ${ms(a.delays[a.delays.length - 1])} (stagger)`;
  rows.push(
    ['Duration', a.duration ? approx + ms(a.duration) + (a.durationMax > a.duration + 49 ? ' – ' + ms(a.durationMax) : '') : '—'],
    ['Delay', delays],
    ['Easing', a.easing === '—' ? '—' : approx + a.easing],
    ['Repeat', a.iterations],
  );
  for (const p of a.props.slice(0, 6)) rows.push([p.prop, `${p.from || '—'} → ${p.to || '—'}`]);
  return rows;
}

function specTable(rows, width) {
  const table = stack('Specs', 'VERTICAL', 0);
  for (const [key, value] of rows) {
    const row = stack(key, 'HORIZONTAL', 12);
    row.paddingTop = row.paddingBottom = 6;
    row.strokes = solid(COLOR.line);
    row.strokeTopWeight = 1;
    row.strokeBottomWeight = row.strokeLeftWeight = row.strokeRightWeight = 0;
    addText(row, text(key, 12, COLOR.muted, 'medium', 16), KEY);
    addText(row, text(value, 12, COLOR.ink, 'regular', 16), width - KEY - 12);
    table.appendChild(row);
  }
  return table;
}

function frames(a, width) {
  if (a.wide) {
    const row = stack('States (horizontal)', 'HORIZONTAL', 12);
    for (const f of a.frames) {
      const column = stack(f.label, 'VERTICAL', 6);
      const image = imageRect(f.label, f.data, STATE, f.h * STATE / f.w);
      image.cornerRadius = 6;
      image.strokes = solid(COLOR.line);
      column.appendChild(image);
      addText(column, text(f.label, 12, COLOR.muted, 'medium'), STATE);
      row.appendChild(column);
    }
    return row;
  }
  const row = stack('Frames', 'HORIZONTAL', 8);
  const size = (width - 16) / 3;
  for (const f of a.frames.slice(0, 3)) {
    const column = stack(f.label, 'VERTICAL', 6);
    const box = figma.createFrame();
    box.name = 'Frame';
    box.resize(size, size * 0.75);
    box.fills = solid(COLOR.surface);
    box.cornerRadius = 6;
    const k = Math.min((size - 8) / f.w, (size * 0.75 - 8) / f.h);
    const image = imageRect(f.label, f.data, f.w * k, f.h * k);
    box.appendChild(image);
    image.x = (size - image.width) / 2;
    image.y = (size * 0.75 - image.height) / 2;
    column.appendChild(box);
    addText(column, text(f.label, 12, COLOR.muted, 'medium'), size);
    row.appendChild(column);
  }
  return row;
}

function card(a) {
  const width = a.wide ? Math.max(CARD, a.frames.length * (STATE + 12) - 12) : CARD;
  const node = stack(`${a.n}. ${a.title}`, 'VERTICAL', 12, 16);
  node.fills = solid(COLOR.white);
  node.strokes = solid(COLOR.line);
  node.cornerRadius = 8;

  const head = stack('Header', 'HORIZONTAL', 10);
  head.counterAxisAlignItems = 'CENTER';
  head.appendChild(marker(a.n));
  addText(head, text(a.title, 16, COLOR.ink, 'bold', 24), width - 38);
  node.appendChild(head);

  const kind = stack('Interaction', 'HORIZONTAL', 6);
  kind.counterAxisAlignItems = 'CENTER';
  const tag = stack(a.interaction.label, 'HORIZONTAL', 0);
  tag.paddingLeft = tag.paddingRight = 8;
  tag.paddingTop = tag.paddingBottom = 4;
  tag.cornerRadius = 4;
  tag.fills = solid(COLOR.tag);
  tag.appendChild(text(a.interaction.label.toUpperCase(), 12, COLOR.tagInk, 'bold'));
  kind.appendChild(tag);
  kind.appendChild(text(a.interaction.explanation, 12, COLOR.muted, 'regular'));
  node.appendChild(kind);
  addText(node, text(a.description, 13, COLOR.ink, 'regular', 20), width);
  if (a.notVisible) {
    const note = stack('Not visible', 'HORIZONTAL', 0, 8);
    note.paddingLeft = note.paddingRight = 12;
    note.cornerRadius = 6;
    note.fills = solid(COLOR.warnBg);
    addText(note, text('Not visible in the screenshot: this element was empty when the page was captured, so its marker points at a blank area.', 12, COLOR.warnInk, 'medium', 16), width - 24);
    node.appendChild(note);
  }

  if (a.frames.length) node.appendChild(frames(a, width));
  node.appendChild(specTable(specs(a), width));
  return node;
}

// One frame per size, side by side: desktop (with its breakdown), then tablet and mobile.
async function build(data) {
  for (const style of Object.values(FONT)) await figma.loadFontAsync({ family: 'Inter', style });
  const versions = [data].concat(Array.isArray(data.responsive) ? data.responsive : []);
  const roots = versions.map(layout);
  const gap = 120;
  const center = figma.viewport.center;
  const total = roots.reduce((sum, root) => sum + root.width, gap * (roots.length - 1));
  let x = Math.round(center.x - total / 2);
  for (const root of roots) {
    root.x = x;
    root.y = Math.round(center.y);
    x += Math.round(root.width) + gap;
  }
  figma.currentPage.selection = roots;
  figma.viewport.scrollAndZoomIntoView(roots);
  return { animations: (data.animations || []).length, sizes: roots.length };
}

function layout(data) {
  const sections = (data.sections || []).filter((s) => s && Number.isFinite(s.y));
  const animations = (data.animations || []).map(clean);
  const sectionName = (s) => `${String(s.n).padStart(2, '0')}  ${s.name || 'Section'}`;

  const size = data.label ? ` — ${data.label} ${data.width}` : '';
  const root = stack(`Skrincute — ${data.title || data.url || 'Capture'}${size}`, 'HORIZONTAL', 48, 48);
  root.counterAxisAlignItems = 'MIN';
  root.fills = solid(COLOR.surface);

  if (sections.length) {
    const labels = figma.createFrame();
    labels.name = 'Sections';
    labels.resize(220, data.height);
    labels.fills = [];
    labels.clipsContent = false;
    root.appendChild(labels);
    let labelBottom = -Infinity;
    for (const s of sections) {
      const line = figma.createRectangle();
      line.name = 'Section edge';
      line.resize(220, 2);
      line.fills = solid(COLOR.accent);
      labels.appendChild(line);
      line.y = Math.min(s.y, data.height - 2);
      const label = addText(labels, text(sectionName(s), 14, COLOR.ink, 'bold', 20), 220);
      label.y = Math.min(Math.max(s.y + 10, labelBottom + 8), data.height - label.height);
      labelBottom = label.y + label.height;
    }
  }

  const shot = figma.createFrame();
  shot.name = 'Screenshot';
  shot.resize(data.width, data.height);
  shot.fills = solid(COLOR.white);
  root.appendChild(shot);
  (data.slices || []).forEach((s, i) => {
    const rect = imageRect(`Part ${i + 1}`, s.data, data.width, s.h);
    shot.appendChild(rect);
    rect.y = s.y;
  });

  // Areas that came out empty: outline them so they are not mistaken for design.
  for (const b of (data.blank || []).filter((b) => b && b.w > 0 && b.h > 0)) {
    const box = figma.createRectangle();
    box.name = 'Looks empty';
    box.resize(b.w, b.h);
    box.x = b.x;
    box.y = b.y;
    box.fills = [];
    box.strokes = solid(COLOR.warnLine);
    box.strokeWeight = 3;
    box.dashPattern = [12, 8];
    shot.appendChild(box);
    const label = stack('Looks empty label', 'HORIZONTAL', 0, 6);
    label.paddingLeft = label.paddingRight = 10;
    label.cornerRadius = 4;
    label.fills = solid(COLOR.warnBg);
    label.appendChild(text('Looks empty in the capture', 12, COLOR.warnInk, 'bold'));
    shot.appendChild(label);
    label.x = b.x + 8;
    label.y = b.y + 8;
  }

  if (animations.length) {
    const placed = [];
    const clash = (x, y) => placed.some((q) => Math.abs(q.x - x) < 30 && Math.abs(q.y - y) < 30);
    for (const a of animations) {
      const dot = marker(a.n);
      shot.appendChild(dot);
      // Top-left corner of the element, inside the screenshot; slide right (then down) past markers already there.
      let x = Math.min(Math.max(a.rect.x + 4, 4), data.width - 32);
      let y = Math.min(Math.max(a.rect.y + 4, 4), data.height - 32);
      for (let i = 0; i < 60 && clash(x, y); i++) {
        x += 32;
        if (x > data.width - 32) { x = Math.min(Math.max(a.rect.x + 4, 4), data.width - 32); y += 32; }
      }
      dot.x = x;
      dot.y = y;
      placed.push({ x, y });
    }
    const panel = stack('Animation breakdown', 'VERTICAL', 16);
    panel.appendChild(text('Animation breakdown', 24, COLOR.ink, 'bold', 32));
    panel.appendChild(text(`${animations.length} animation${animations.length > 1 ? 's' : ''} · ${data.url || ''}`, 12, COLOR.muted));
    let current;
    for (const a of animations) {
      const section = sections.find((s) => s.n === a.section);
      if (section && a.section !== current) {
        const heading = text(sectionName(section), 16, COLOR.ink, 'bold', 24);
        panel.appendChild(heading);
      }
      current = a.section;
      panel.appendChild(card(a));
    }
    root.appendChild(panel);
  }

  return root;
}

figma.ui.onmessage = async (message) => {
  if (message.type === 'settings') await figma.clientStorage.setAsync('settings', message.settings);
  if (message.type !== 'build') return;
  try {
    const { animations: count, sizes } = await build(message.data);
    const versions = sizes > 1 ? `, in ${sizes} sizes` : '';
    figma.ui.postMessage({
      type: 'done',
      text: count ? `Added to canvas with ${count} animation${count === 1 ? '' : 's'}${versions}.` : `Screenshot added to canvas${versions}.`,
      warnings: message.data.warnings || [],
    });
  } catch (error) {
    figma.ui.postMessage({ type: 'error', text: String(error.message || error) });
  }
};
