import type Konva from 'konva';

// Konva ships UMD only; loaded via <script src="konva.js"> before this module.
// The import above is type-only (elided at runtime); `KonvaGlobal` is the runtime global.
const KonvaGlobal = (window as unknown as { Konva: typeof Konva }).Konva;
import { normalizeRect, textFontSize, unionBounds, type Rect } from '../shared/geometry.js';
import type { Settings } from '../shared/settings.js';

type Tool = 'select' | 'rect' | 'ellipse' | 'arrow' | 'blur' | 'text' | 'erase';
type Kind = 'base' | 'paste' | 'rect' | 'ellipse' | 'arrow' | 'text' | 'blur' | 'erase';

interface Serialized {
  kind: Kind;
  x: number; y: number; width: number; height: number;
  scaleX: number; scaleY: number;
  src?: string; text?: string; fontSize?: number; stroke?: string; strokeWidth?: number; fill?: string;
  points?: number[]; blockSize?: number;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const holder = document.getElementById('stageHolder') as HTMLDivElement;
const flowEl = $('flow');
const flowSize = $<HTMLInputElement>('flowSize');

const stage = new KonvaGlobal.Stage({ container: holder, width: 800, height: 600 });
(window as unknown as { tinyshotStage?: Konva.Stage }).tinyshotStage = stage;
const layer = new KonvaGlobal.Layer();
stage.add(layer);
const tr = new KonvaGlobal.Transformer({ enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'], rotateEnabled: false });
layer.add(tr);

let tool: Tool = 'select';
let currentFile = '';
let baseImage: HTMLImageElement | null = null;
let settings: Settings | null = null;
const stateByFile = new Map<string, Serialized[]>();
let clipboardDataUrl: string | null = null;
let dragStart: { x: number; y: number } | null = null;
let preview: Konva.Node | null = null;

const kindOf = (n: Konva.Node): Kind => (n as Konva.Node & { tinyshotKind?: Kind }).tinyshotKind ?? 'rect';
const tag = (n: Konva.Node, k: Kind): void => {
  (n as Konva.Node & { tinyshotKind?: Kind }).tinyshotKind = k;
};

function pointerPos(): { x: number; y: number } {
  const p = stage.getPointerPosition();
  return p ?? { x: 0, y: 0 };
}

function color(): string {
  return ($('color') as HTMLInputElement).value;
}
function strokeWidth(): number {
  return Number(($('width') as HTMLInputElement).value);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Canvas = union of all items (Q17). Shifts items so the union sits at a padding. */
function fitCanvas(): void {
  const nodes = layer.children.filter((n) => n !== tr);
  const rects: Rect[] = [];
  for (const n of nodes) {
    const r = n.getClientRect({ relativeTo: stage });
    if (r.width > 0 && r.height > 0) rects.push({ x: r.x, y: r.y, width: r.width, height: r.height });
  }
  const union = unionBounds(rects);
  if (!union) return;
  const PAD = 20;
  if (union.x < PAD || union.y < PAD) {
    const dx = PAD - union.x;
    const dy = PAD - union.y;
    for (const n of nodes) n.position({ x: n.x() + dx, y: n.y() + dy });
    layer.batchDraw();
  }
  stage.width(Math.max(200, union.width + PAD * 2));
  stage.height(Math.max(200, union.height + PAD * 2));
  layer.batchDraw();
}

function checkerboard(): string {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = '#ccc';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(8, 8, 8, 8);
  return c.toDataURL();
}

function pixelatePatch(region: Rect, blockSize = 10): string {
  const base = layer.children.find((n) => kindOf(n) === 'base');
  if (!base || !baseImage) return '';
  const br = base.getClientRect({ relativeTo: stage });
  const sx = baseImage.naturalWidth / br.width;
  const sy = baseImage.naturalHeight / br.height;
  const srcX = (region.x - br.x) * sx;
  const srcY = (region.y - br.y) * sy;
  const srcW = region.width * sx;
  const srcH = region.height * sy;
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(srcW / blockSize));
  small.height = Math.max(1, Math.round(srcH / blockSize));
  const sctx = small.getContext('2d')!;
  sctx.drawImage(baseImage, srcX, srcY, srcW, srcH, 0, 0, small.width, small.height);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(region.width));
  out.height = Math.max(1, Math.round(region.height));
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(small, 0, 0, out.width, out.height);
  return out.toDataURL();
}

function serialize(): Serialized[] {
  return layer.children
    .filter((n) => n !== tr)
    .map((n) => {
      const r = n.getClientRect({ relativeTo: stage });
      const base: Serialized = {
        kind: kindOf(n), x: n.x(), y: n.y(), width: r.width, height: r.height,
        scaleX: n.scaleX(), scaleY: n.scaleY(),
      };
      if (n instanceof KonvaGlobal.Image && (n.attrs.image as HTMLImageElement).src) base.src = (n.attrs.image as HTMLImageElement).src;
      if (n instanceof KonvaGlobal.Text) { base.text = n.text(); base.fontSize = n.fontSize(); base.fill = n.fill() as string; }
      if (n instanceof KonvaGlobal.Shape) {
        base.stroke = n.stroke() as string | undefined;
        base.strokeWidth = n.strokeWidth() as number | undefined;
        base.fill = n.fill() as string | undefined;
      }
      if (n instanceof KonvaGlobal.Arrow) base.points = n.points();
      if (kindOf(n) === 'blur') base.blockSize = 10;
      return base;
    });
}

async function restore(items: Serialized[]): Promise<void> {
  layer.children.filter((n: Konva.Node) => n !== tr).forEach((n: Konva.Node) => n.destroy());
  tr.nodes([]);
  // Sequential: async rebuilds (base/paste/blur) must land in z-order,
  // or the base image loads last and covers everything drawn beneath it.
  for (const s of items) await rebuild(s);
  layer.batchDraw();
}

async function rebuild(s: Serialized): Promise<void> {
  let node: Konva.Node | null = null;
  if ((s.kind === 'base' || s.kind === 'paste') && s.src) {
    const img = await loadImage(s.src);
    if (s.kind === 'base') baseImage = img;
    node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
  } else if (s.kind === 'rect') {
    node = new KonvaGlobal.Rect({ x: s.x, y: s.y, width: s.width, height: s.height, stroke: s.stroke, strokeWidth: s.strokeWidth, draggable: true });
  } else if (s.kind === 'ellipse') {
    node = new KonvaGlobal.Ellipse({ x: s.x + s.width / 2, y: s.y + s.height / 2, radiusX: s.width / 2, radiusY: s.height / 2, stroke: s.stroke, strokeWidth: s.strokeWidth, draggable: true });
  } else if (s.kind === 'arrow') {
    node = new KonvaGlobal.Arrow({ points: s.points ?? [0, 0, 10, 10], x: s.x, y: s.y, stroke: s.stroke, strokeWidth: s.strokeWidth, pointerLength: 12, pointerWidth: 12, draggable: true });
  } else if (s.kind === 'text') {
    node = new KonvaGlobal.Text({ x: s.x, y: s.y, width: s.width, text: s.text ?? '', fontSize: s.fontSize ?? 24, fill: s.fill ?? '#000', draggable: true });
  } else if (s.kind === 'blur') {
    const src = s.src ?? pixelatePatch({ x: s.x, y: s.y, width: s.width, height: s.height }, s.blockSize);
    const img = await loadImage(src);
    node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
  } else if (s.kind === 'erase') {
    node = new KonvaGlobal.Rect({ x: s.x, y: s.y, width: s.width, height: s.height, fillPatternImage: new Image(), draggable: true });
    (node as Konva.Rect).fillPatternImage((await loadImage(checkerboard())));
  }
  if (!node) return;
  tag(node, s.kind);
  node.scale({ x: s.scaleX, y: s.scaleY });
  wire(node);
  layer.add(node as Konva.Shape);
  tr.moveToTop();
  layer.batchDraw();
  fitCanvas();
}

let dragGroup: { leader: Konva.Node; starts: Map<Konva.Node, { x: number; y: number }> } | null = null;

function wire(node: Konva.Node): void {
  node.on('click tap', (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (suppressClick) { suppressClick = false; return; } // click after a draw must not re-select what's underneath
    if (e.evt.ctrlKey || e.evt.metaKey) {
      const sel = tr.nodes();
      tr.nodes(sel.includes(node) ? sel.filter((n) => n !== node) : [...sel, node]);
    } else {
      tr.nodes([node]);
      tr.keepRatio(kindOf(node) === 'paste' || kindOf(node) === 'base' || kindOf(node) === 'blur');
    }
    layer.batchDraw();
  });
  // Group drag: dragging one of several selected nodes moves them all together.
  node.on('dragstart', () => {
    if (dragGroup) return; // first dragstart wins; the other node is a follower
    const sel = tr.nodes();
    if (sel.length > 1 && sel.includes(node)) {
      dragGroup = { leader: node, starts: new Map(sel.map((n) => [n, { x: n.x(), y: n.y() }])) };
      // Freeze followers natively; dragmove positions them from the leader's delta.
      for (const n of sel) if (n !== node) n.dragBoundFunc(() => dragGroup!.starts.get(n)!);
    }
  });
  node.on('dragmove', () => {
    if (!dragGroup) return;
    const leaderStart = dragGroup.starts.get(dragGroup.leader);
    if (!leaderStart) return;
    // Re-apply from the leader's delta: Konva's lazy native drag can move a
    // follower after the leader's handler already positioned it.
    const dx = dragGroup.leader.x() - leaderStart.x;
    const dy = dragGroup.leader.y() - leaderStart.y;
    for (const [n, s] of dragGroup.starts) if (n !== dragGroup.leader) n.position({ x: s.x + dx, y: s.y + dy });
    layer.batchDraw();
  });
  node.on('dragend', () => {
    if (dragGroup) for (const n of dragGroup.starts.keys()) { n.draggable(true); n.dragBoundFunc(undefined); }
    dragGroup = null;
  });
  node.on('dragend transformend', () => {
    if (kindOf(node) === 'blur' && node instanceof KonvaGlobal.Image) {
      const r = node.getClientRect({ relativeTo: stage });
      const patch = pixelatePatch({ x: r.x, y: r.y, width: r.width, height: r.height });
      if (patch) void loadImage(patch).then((img) => { node.image(img); layer.batchDraw(); });
    }
    fitCanvas();
  });
}

function makeNode(kind: Kind, r: Rect): Konva.Node {
  if (kind === 'rect') return new KonvaGlobal.Rect({ x: r.x, y: r.y, width: r.width, height: r.height, stroke: color(), strokeWidth: strokeWidth(), draggable: true });
  if (kind === 'ellipse') return new KonvaGlobal.Ellipse({ x: r.x + r.width / 2, y: r.y + r.height / 2, radiusX: r.width / 2, radiusY: r.height / 2, stroke: color(), strokeWidth: strokeWidth(), draggable: true });
  if (kind === 'arrow') return new KonvaGlobal.Arrow({ points: [r.x, r.y, r.x + r.width, r.y + r.height], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12, draggable: true });
  if (kind === 'erase') {
    const node = new KonvaGlobal.Rect({ x: r.x, y: r.y, width: r.width, height: r.height, draggable: true });
    void loadImage(checkerboard()).then((img) => { node.fillPatternImage(img); layer.batchDraw(); });
    return node;
  }
  // blur: pixelated patch of the underlying base image
  const patch = pixelatePatch(r);
  const img = new Image();
  img.src = patch;
  const node = new KonvaGlobal.Image({ image: img, x: r.x, y: r.y, width: r.width, height: r.height, draggable: true });
  return node;
}

/** After a text drag: show a blinking-caret textarea over the dragged area; Enter/blur commits it. */
function startTextEdit(r: Rect): void {
  const fontSize = textFontSize(r.height);
  const ta = document.createElement('textarea');
  ta.className = 'textEdit';
  ta.style.left = `${r.x}px`;
  ta.style.top = `${r.y}px`;
  ta.style.width = `${r.width}px`;
  ta.style.height = `${r.height}px`;
  ta.style.fontSize = `${fontSize}px`;
  ta.style.color = color();
  ta.style.textAlign = 'right';
  holder.appendChild(ta);
  // Bold blinking caret bar pinned to the right edge of the dragged area.
  const caretBar = document.createElement('div');
  caretBar.className = 'textCaret';
  caretBar.style.left = `${r.x + r.width - 6}px`;
  caretBar.style.top = `${r.y + 2}px`;
  caretBar.style.height = `${Math.max(4, r.height - 4)}px`;
  holder.appendChild(caretBar);
  let done = false;
  const finish = (commit: boolean): void => {
    if (done) return;
    done = true;
    const value = ta.value;
    ta.remove();
    caretBar.remove();
    if (!commit || !value) { setTool('select'); return; }
    const node = new KonvaGlobal.Text({ x: r.x, y: r.y, width: r.width, align: 'right', text: value, fontSize, fill: color(), draggable: true });
    tag(node, 'text');
    wire(node);
    layer.add(node as Konva.Shape);
    tr.moveToTop();
    tr.nodes([node]);
    setTool('select');
    fitCanvas();
  };
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') finish(false);
  });
  ta.addEventListener('blur', () => finish(true));
  ta.focus();
}

stage.on('mousedown', () => {
  if (tool === 'select') return;
  const p = pointerPos();
  dragStart = p;
  // Arrows preview as a live arrow; other tools as a translucent rect.
  preview = tool === 'arrow'
    ? new KonvaGlobal.Arrow({ points: [p.x, p.y, p.x, p.y], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12 })
    : new KonvaGlobal.Rect({ x: p.x, y: p.y, width: 0, height: 0, fill: 'rgba(26,127,55,0.25)', stroke: '#1a7f37' });
  layer.add(preview as Konva.Shape);
});
stage.on('mousemove', () => {
  if (!dragStart || !preview) return;
  const p = pointerPos();
  if (preview instanceof KonvaGlobal.Arrow) {
    preview.points([dragStart.x, dragStart.y, p.x, p.y]);
  } else {
    const r = normalizeRect(dragStart.x, dragStart.y, p.x, p.y);
    preview.position({ x: r.x, y: r.y });
    preview.width(r.width);
    preview.height(r.height);
  }
  layer.batchDraw();
});
stage.on('mouseup', () => {
  if (!dragStart || !preview) return;
  const end = pointerPos();
  const start = dragStart;
  const r = normalizeRect(start.x, start.y, end.x, end.y);
  preview.destroy();
  preview = null;
  dragStart = null;
  if (r.width < 3 || r.height < 3) return;
  if (tool === 'text') { startTextEdit(r); return; }
  const kind = tool as Exclude<Tool, 'select' | 'text'>;
  const node = kind === 'arrow'
    ? new KonvaGlobal.Arrow({ points: [start.x, start.y, end.x, end.y], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12, draggable: true })
    : makeNode(kind, r);
  tag(node, kind);
  wire(node);
  layer.add(node as Konva.Shape);
  tr.moveToTop();
  tr.nodes([node]); // every created element is immediately selected, framed with handles
  tr.keepRatio(kind === 'blur');
  suppressClick = true; // the click following this mouseup must not re-select the item underneath
  setTool('select');
  fitCanvas();
});

// Ctrl-drag on empty canvas: rubber-band multi-select, then drag the group together.
let selStart: { x: number; y: number } | null = null;
let selPreview: Konva.Node | null = null;
let suppressClick = false;
stage.on('mousedown', (e: Konva.KonvaEventObject<MouseEvent>) => {
  if (tool !== 'select' || !e.evt.ctrlKey || e.target !== stage) return;
  selStart = pointerPos();
  selPreview = new KonvaGlobal.Rect({ x: selStart.x, y: selStart.y, width: 0, height: 0, fill: 'rgba(26,127,55,0.15)', stroke: '#1a7f37', strokeWidth: 1, dash: [4, 4] });
  layer.add(selPreview as Konva.Shape);
});
stage.on('mousemove', () => {
  // Last word on follower positions: Konva's lazy native drag can move a
  // follower after its dragmove handler already placed it.
  if (dragGroup) {
    const leaderStart = dragGroup.starts.get(dragGroup.leader);
    if (leaderStart) {
      const dx = dragGroup.leader.x() - leaderStart.x;
      const dy = dragGroup.leader.y() - leaderStart.y;
      for (const [n, s] of dragGroup.starts) if (n !== dragGroup.leader) n.position({ x: s.x + dx, y: s.y + dy });
      layer.batchDraw();
    }
  }
  if (!selStart || !selPreview) return;
  const r = normalizeRect(selStart.x, selStart.y, pointerPos().x, pointerPos().y);
  selPreview.position({ x: r.x, y: r.y });
  selPreview.width(r.width);
  selPreview.height(r.height);
  layer.batchDraw();
});
stage.on('mouseup', () => {
  if (!selStart || !selPreview) return;
  const r = normalizeRect(selStart.x, selStart.y, pointerPos().x, pointerPos().y);
  selPreview.destroy();
  selPreview = null;
  selStart = null;
  suppressClick = true; // the click that follows must not clear the new selection
  const picked = layer.children.filter((n: Konva.Node) => {
    if (n === tr) return false;
    const cr = n.getClientRect({ relativeTo: stage });
    return cr.x < r.x + r.width && cr.x + cr.width > r.x && cr.y < r.y + r.height && cr.y + cr.height > r.y;
  });
  tr.nodes(picked as Konva.Shape[]);
  layer.batchDraw();
});
stage.on('mousedown', (e: Konva.KonvaEventObject<MouseEvent>) => {
  // Multi-selection: only the grabbed node drags natively; followers follow via dragmove.
  const sel = tr.nodes();
  if (sel.length > 1 && sel.includes(e.target)) for (const n of sel) if (n !== e.target) n.draggable(false);
});
stage.on('mouseup', () => {
  if (dragGroup) for (const n of dragGroup.starts.keys()) n.draggable(true);
});
stage.on('click tap', (e: Konva.KonvaEventObject<MouseEvent>) => {
  if (suppressClick) { suppressClick = false; return; }
  if (e.target === stage) { tr.nodes([]); layer.batchDraw(); }
});

const shapeMain = $('shapeMain');
const shapeGroup = shapeMain.closest('.split') as HTMLElement;
const shapeChevron = $('shapeChevron');
const shapeIcons: Record<'rect' | 'ellipse', string> = {
  rect: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  ellipse: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="8" ry="6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
};
const shapeTitles: Record<'rect' | 'ellipse', string> = { rect: 'Rectangle (R)', ellipse: 'Ellipse (O)' };
let lastShape: 'rect' | 'ellipse' = 'rect';

function setTool(t: Tool): void {
  tool = t;
  if (t === 'rect' || t === 'ellipse') {
    lastShape = t;
    shapeMain.innerHTML = shapeIcons[t];
    shapeMain.title = shapeTitles[t];
    shapeMain.dataset.tool = t;
  }
  document.querySelectorAll<HTMLButtonElement>('#toolbar [data-tool]').forEach((b) => {
    const on = b.dataset.tool === t;
    b.classList.toggle('active', on);
    if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(on));
  });
  // While a draw tool is active, pressing on an item must draw, not drag it.
  layer.children.forEach((n: Konva.Node) => { if (n !== tr && n !== preview) n.draggable(t === 'select'); });
}
document.querySelectorAll<HTMLButtonElement>('#toolbar [data-tool]').forEach((b) => {
  if (b.id === 'shapeMain') return; // split-button main has its own handler (last shape)
  b.addEventListener('click', () => { setTool(b.dataset.tool as Tool); closeShapeMenu(); });
});
// Split button: main area re-activates the last shape; chevron opens the menu.
shapeMain.addEventListener('click', () => setTool(lastShape));
function closeShapeMenu(): void {
  shapeGroup.classList.remove('open');
  shapeChevron.setAttribute('aria-expanded', 'false');
}
shapeChevron.addEventListener('click', (e) => {
  e.stopPropagation();
  const open = shapeGroup.classList.toggle('open');
  shapeChevron.setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', (e) => { if (!shapeGroup.contains(e.target as Node)) closeShapeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeShapeMenu(); });
// Single-key tool shortcuts (ignored while typing).
const toolKeys: Record<string, Tool> = { v: 'select', r: 'rect', o: 'ellipse', a: 'arrow', b: 'blur', t: 'text', e: 'erase' };
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = toolKeys[e.key.toLowerCase()];
  if (t) setTool(t);
});
// Colour swatch + stroke width readout.
const swatchBar = document.querySelector<HTMLElement>('.swatchBar');
($('color') as HTMLInputElement).addEventListener('input', (e) => { if (swatchBar) swatchBar.style.background = (e.target as HTMLInputElement).value; });
const widthInput = $('width') as HTMLInputElement;
const widthValue = $('widthValue') as HTMLOutputElement;
widthInput.addEventListener('input', () => { widthValue.textContent = `${widthInput.value}px`; });
$('saveBtn').addEventListener('click', () => void saveCurrent());

function exportDataUrl(): string {
  const dataUrl = stage.toDataURL({ x: 0, y: 0, width: stage.width(), height: stage.height(), pixelRatio: 1 });
  const eraseRects = layer.children
    .filter((n: Konva.Node) => n !== tr && kindOf(n) === 'erase')
    .map((n: Konva.Node) => n.getClientRect({ relativeTo: stage }));
  if (eraseRects.length === 0) return dataUrl;
  const img = new Image();
  img.src = dataUrl;
  const c = document.createElement('canvas');
  c.width = stage.width();
  c.height = stage.height();
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  for (const r of eraseRects) ctx.clearRect(r.x, r.y, r.width, r.height);
  return c.toDataURL('image/png');
}

async function saveCurrent(): Promise<void> {
  if (!currentFile) return;
  const dataUrl = exportDataUrl();
  stateByFile.set(currentFile, serialize());
  await window.tinyshot.saveEditor({ file: currentFile, dataUrl });
}

async function openFile(file: string): Promise<void> {
  if (currentFile) stateByFile.set(currentFile, serialize());
  currentFile = file;
  $('fileName').textContent = file.split(/[\\/]/).pop() ?? file;
  const saved = stateByFile.get(file);
  if (saved) {
    restore(saved);
    return;
  }
  layer.children.filter((n: Konva.Node) => n !== tr).forEach((n: Konva.Node) => n.destroy());
  tr.nodes([]);
  const dataUrl = await window.tinyshot.readImage(file);
  baseImage = await loadImage(dataUrl);
  const node = new KonvaGlobal.Image({ image: baseImage, x: 0, y: 0, width: baseImage.naturalWidth, height: baseImage.naturalHeight, draggable: true });
  tag(node, 'base');
  wire(node);
  layer.add(node as Konva.Shape);
  tr.moveToTop();
  fitCanvas();
}

async function refreshFlow(): Promise<void> {
  const files = await window.tinyshot.listRecent(100);
  flowEl.innerHTML = '';
  for (const file of files) {
    const img = document.createElement('img');
    img.src = await window.tinyshot.readImage(file);
    img.title = file;
    img.style.height = `${settings?.flowThumbSize ?? 120}px`;
    img.classList.toggle('active', file === currentFile);
    img.addEventListener('click', () => void openFile(file));
    flowEl.appendChild(img);
  }
}

flowSize.addEventListener('input', () => {
  const size = Number(flowSize.value);
  if (settings) settings.flowThumbSize = size;
  flowEl.querySelectorAll<HTMLImageElement>('img').forEach((img) => { img.style.height = `${size}px`; });
});

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const sel = tr.nodes();
    sel.forEach((n: Konva.Node) => n.destroy());
    tr.nodes([]);
    fitCanvas();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
    clipboardDataUrl = exportDataUrl();
    void window.tinyshot.copyImage(clipboardDataUrl);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardDataUrl) {
    const p = pointerPos();
    void loadImage(clipboardDataUrl).then((img) => {
      const node = new KonvaGlobal.Image({ image: img, x: p.x, y: p.y, width: img.naturalWidth, height: img.naturalHeight, draggable: true });
      tag(node, 'paste');
      wire(node);
      layer.add(node as Konva.Shape);
      tr.moveToTop();
      tr.nodes([node]);
      fitCanvas();
    });
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    void saveCurrent();
  }
});
window.addEventListener('beforeunload', () => void saveCurrent());

window.tinyshot.onEditorInit(async (args) => {
  settings = await window.tinyshot.getSettings();
  flowSize.value = String(settings.flowThumbSize);
  await openFile(args.file);
  await refreshFlow();
});
