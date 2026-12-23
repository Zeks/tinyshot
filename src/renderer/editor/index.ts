import type Konva from 'konva';

// Konva ships UMD only; loaded via <script src="konva.js"> before this module.
// The import above is type-only (elided at runtime); `KonvaGlobal` is the runtime global.
const KonvaGlobal = (window as unknown as { Konva: typeof Konva }).Konva;
import { normalizeRect, textFontSize, unionBounds, unzoomPoint, zoomPoint, type Point, type Rect } from '../shared/geometry.js';
import type { Settings } from '../shared/settings.js';
import { UndoStack } from '../shared/undoStack.js';

type Tool = 'select' | 'rect' | 'ellipse' | 'arrow' | 'blur' | 'text' | 'erase';
type Kind = 'base' | 'paste' | 'rect' | 'ellipse' | 'arrow' | 'text' | 'blur' | 'erase';

/** Image reference: the original screenshot, by stem + date folder (never an absolute path). */
interface ImageRef { stem: string; dateFolder: string; }

interface Serialized {
  kind: Kind;
  x: number; y: number; width: number; height: number;
  scaleX: number; scaleY: number;
  src?: string; ref?: ImageRef; text?: string; fontSize?: number; stroke?: string; strokeWidth?: number; fill?: string;
  points?: number[]; blurRadius?: number;
}

/** `{stem, dateFolder}` for a screenshot path (no node:path in the renderer). */
function refOf(file: string): ImageRef {
  const parts = file.split(/[\\/]+/);
  const idx = parts.lastIndexOf('screenshots');
  const stem = parts[parts.length - 1].replace(/\.png$/i, '');
  const next = idx >= 0 ? parts[idx + 1] ?? '' : '';
  return { stem, dateFolder: /^\d{8}$/.test(next) ? next : '' };
}

const getRef = (n: Konva.Node): ImageRef | undefined => (n as Konva.Node & { tinyshotRef?: ImageRef }).tinyshotRef;
const setRef = (n: Konva.Node, ref: ImageRef): void => {
  (n as Konva.Node & { tinyshotRef?: ImageRef }).tinyshotRef = ref;
};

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
let clipboardMem: { dataUrl: string; payload?: string } | null = null;
let dragStart: { x: number; y: number } | null = null;
let preview: Konva.Node | null = null;

const undoStack = new UndoStack<Serialized[]>(100);
function pushUndo(): void {
  undoStack.push(serialize());
  refreshUndoButtons();
}
async function undo(): Promise<void> {
  const prev = undoStack.undo(serialize());
  if (prev) { await restore(prev); refreshUndoButtons(); scheduleAutoSave(); }
}
async function redo(): Promise<void> {
  const next = undoStack.redo(serialize());
  if (next) { await restore(next); refreshUndoButtons(); scheduleAutoSave(); }
}
function refreshUndoButtons(): void {
  const u = document.getElementById('undoBtn') as HTMLButtonElement | null;
  const r = document.getElementById('redoBtn') as HTMLButtonElement | null;
  if (u) u.disabled = !undoStack.canUndo;
  if (r) r.disabled = !undoStack.canRedo;
}

const kindOf = (n: Konva.Node): Kind => (n as Konva.Node & { tinyshotKind?: Kind }).tinyshotKind ?? 'rect';
const tag = (n: Konva.Node, k: Kind): void => {
  (n as Konva.Node & { tinyshotKind?: Kind }).tinyshotKind = k;
};

/** Undo the stage zoom (position + scale) so display px become stage coords. */
function unzoom(p: Point): Point {
  return unzoomPoint(p, { x: stage.x(), y: stage.y() }, stage.scaleX());
}
function zoom(p: Point): Point {
  return zoomPoint(p, { x: stage.x(), y: stage.y() }, stage.scaleX());
}

function pointerPos(): { x: number; y: number } {
  const p = stage.getPointerPosition();
  return p ? unzoom(p) : { x: 0, y: 0 };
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

/** Gaussian-blurred copy of the base image under `region` (canvas filter: blur). */
function gaussianPatch(region: Rect, radius = 8): string {
  const base = layer.children.find((n) => kindOf(n) === 'base');
  if (!base || !baseImage) return '';
  const br = base.getClientRect({ relativeTo: stage });
  const sx = baseImage.naturalWidth / br.width;
  const sy = baseImage.naturalHeight / br.height;
  // Sample with a bleed margin so the blur has real pixels to average at the edges.
  const pad = radius * 2;
  const sample = document.createElement('canvas');
  sample.width = Math.max(1, Math.round((region.width + pad * 2) * sx));
  sample.height = Math.max(1, Math.round((region.height + pad * 2) * sy));
  const sctx = sample.getContext('2d')!;
  sctx.drawImage(baseImage, (region.x - pad - br.x) * sx, (region.y - pad - br.y) * sy, sample.width, sample.height, 0, 0, sample.width, sample.height);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(region.width));
  out.height = Math.max(1, Math.round(region.height));
  const octx = out.getContext('2d')!;
  octx.filter = `blur(${radius}px)`;
  octx.drawImage(sample, -pad, -pad, out.width + pad * 2, out.height + pad * 2);
  octx.filter = 'none';
  return out.toDataURL();
}

function serialize(): Serialized[] {
  return serializeNodes(layer.children.filter((n) => n !== tr));
}

function serializeNodes(nodes: Konva.Node[]): Serialized[] {
  return nodes.map((n) => {
      const r = n.getClientRect({ relativeTo: stage });
      // Ellipse x/y are its centre, but rebuild expects the top-left; and
      // client-rect sizes already include the node scale (reapplied by
      // rebuild) and the stroke (half a strokeWidth on every side).
      const isEllipse = kindOf(n) === 'ellipse';
      const strokeW = n instanceof KonvaGlobal.Shape && n.stroke() ? (n.strokeWidth() ?? 0) : 0;
      const base: Serialized = {
        kind: kindOf(n),
        x: isEllipse ? r.x + strokeW * (n.scaleX() || 1) / 2 : n.x(),
        y: isEllipse ? r.y + strokeW * (n.scaleY() || 1) / 2 : n.y(),
        width: r.width / (n.scaleX() || 1) - strokeW,
        height: r.height / (n.scaleY() || 1) - strokeW,
        scaleX: n.scaleX(), scaleY: n.scaleY(),
      };
      const ref = getRef(n);
      if (ref) base.ref = ref;
      else if (n instanceof KonvaGlobal.Image && (n.attrs.image as HTMLImageElement).src) base.src = (n.attrs.image as HTMLImageElement).src;
      if (n instanceof KonvaGlobal.Text) { base.text = n.text(); base.fontSize = n.fontSize(); base.fill = n.fill() as string; }
      if (n instanceof KonvaGlobal.Shape) {
        base.stroke = n.stroke() as string | undefined;
        base.strokeWidth = n.strokeWidth() as number | undefined;
        base.fill = n.fill() as string | undefined;
      }
      if (n instanceof KonvaGlobal.Arrow) base.points = n.points();
      if (kindOf(n) === 'blur') base.blurRadius = 8;
      return base;
    });
}

async function restore(items: Serialized[], isStale: () => boolean = () => false): Promise<void> {
  layer.children.filter((n: Konva.Node) => n !== tr).forEach((n: Konva.Node) => n.destroy());
  tr.nodes([]);
  // Sequential: async rebuilds (base/paste/blur) must land in z-order,
  // or the base image loads last and covers everything drawn beneath it.
  for (const s of items) {
    if (isStale()) return; // a newer openFile superseded this restore
    await rebuild(s, isStale);
    if (isStale()) return; // rebuild's async load landed after a newer open
  }
  layer.batchDraw();
}

async function rebuild(s: Serialized, isStale: () => boolean = () => false): Promise<Konva.Node | null> {
  let node: Konva.Node | null = null;
  if ((s.kind === 'base' || s.kind === 'paste') && s.ref) {
    // Reference: screenshots first, then the scrapheap; missing everywhere
    // becomes a "Reference not found" placeholder that keeps the ref.
    const dataUrl = await window.tinyshot.resolveRef(s.ref);
    if (isStale()) return null;
    if (!dataUrl) {
      node = new KonvaGlobal.Text({ x: s.x, y: s.y, width: s.width, text: 'Reference not found', fontSize: 16, fill: '#c0392b', draggable: true });
    } else {
      const img = await loadImage(dataUrl);
      if (isStale()) return null;
      if (s.kind === 'base') baseImage = img;
      node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
    }
    setRef(node, s.ref);
  } else if ((s.kind === 'base' || s.kind === 'paste') && s.src) {
    const img = await loadImage(s.src);
    if (isStale()) return null; // don't add a node to a layer a newer open cleared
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
    const src = s.src ?? gaussianPatch({ x: s.x, y: s.y, width: s.width, height: s.height }, s.blurRadius);
    const img = await loadImage(src);
    if (isStale()) return null;
    node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
  } else if (s.kind === 'erase') {
    node = new KonvaGlobal.Rect({ x: s.x, y: s.y, width: s.width, height: s.height, fillPatternImage: new Image(), draggable: true });
    const pattern = await loadImage(checkerboard());
    if (isStale()) return null;
    (node as Konva.Rect).fillPatternImage(pattern);
  }
  if (!node) return null;
  tag(node, s.kind);
  node.scale({ x: s.scaleX, y: s.scaleY });
  wire(node);
  layer.add(node as Konva.Shape);
  tr.moveToTop();
  layer.batchDraw();
  fitCanvas();
  return node;
}

// Group drag is Konva Transformer's built-in multi-node proxy: no manual sync.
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
  node.on('dragstart transformstart', pushUndo);
  node.on('dragend transformend', () => {
    if (kindOf(node) === 'blur' && node instanceof KonvaGlobal.Image) {
      const r = node.getClientRect({ relativeTo: stage });
      const patch = gaussianPatch({ x: r.x, y: r.y, width: r.width, height: r.height });
      if (patch) void loadImage(patch).then((img) => { node.image(img); layer.batchDraw(); });
    }
    fitCanvas();
    scheduleAutoSave();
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
  // blur: Gaussian-blurred patch of the underlying base image
  const patch = gaussianPatch(r);
  const img = new Image();
  img.src = patch;
  const node = new KonvaGlobal.Image({ image: img, x: r.x, y: r.y, width: r.width, height: r.height, draggable: true });
  return node;
}

/** After a text drag: show a blinking-caret textarea over the dragged area; Enter/blur commits it. */
function startTextEdit(r: Rect): void {
  const fontSize = textFontSize(r.height);
  // The textarea is a DOM overlay in container px, so zoom the stage rect back out.
  const scale = stage.scaleX();
  const d = zoom({ x: r.x, y: r.y });
  const ta = document.createElement('textarea');
  ta.className = 'textEdit';
  ta.style.left = `${d.x}px`;
  ta.style.top = `${d.y}px`;
  ta.style.width = `${r.width * scale}px`;
  ta.style.height = `${r.height * scale}px`;
  ta.style.fontSize = `${fontSize * scale}px`;
  ta.style.color = color();
  ta.style.textAlign = 'right';
  holder.appendChild(ta);
  // Bold blinking caret bar pinned to the right edge of the dragged area.
  const caretBar = document.createElement('div');
  caretBar.className = 'textCaret';
  caretBar.style.left = `${d.x + r.width * scale - 6}px`;
  caretBar.style.top = `${d.y + 2}px`;
  caretBar.style.height = `${Math.max(4, r.height * scale - 4)}px`;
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
    scheduleAutoSave();
  };
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') finish(false);
  });
  ta.addEventListener('blur', () => finish(true));
  ta.focus();
}

/** Client coords -> container px (works outside the stage, via its bounding rect). */
function containerCoords(e: MouseEvent): { x: number; y: number } {
  const rc = (holder.firstElementChild as HTMLElement).getBoundingClientRect();
  return { x: e.clientX - rc.left, y: e.clientY - rc.top };
}

/** Client coords -> stage coords (undoes the zoom; works outside the stage). */
function stageCoords(e: MouseEvent): { x: number; y: number } {
  return unzoom(containerCoords(e));
}

/** Grow the canvas so p is inside it. Shifting (when p is left/above) happens once per drag. */
function ensureStageContains(p: { x: number; y: number }, shift: boolean): { x: number; y: number } {
  const PAD = 20;
  let q = p;
  if (shift && (q.x < PAD || q.y < PAD)) {
    const dx = q.x < PAD ? PAD - q.x : 0;
    const dy = q.y < PAD ? PAD - q.y : 0;
    for (const n of layer.children) if (n !== tr) n.position({ x: n.x() + dx, y: n.y() + dy });
    q = { x: q.x + dx, y: q.y + dy };
    layer.batchDraw();
  }
  stage.width(Math.max(stage.width(), q.x + PAD));
  stage.height(Math.max(stage.height(), q.y + PAD));
  return q;
}

function startDraw(p: { x: number; y: number }): void {
  pushUndo(); // snapshot before the draw mutates anything (text commits on blur)
  const q = ensureStageContains(p, true);
  dragStart = q;
  // Arrows preview as a live arrow; other tools as a translucent rect.
  preview = tool === 'arrow'
    ? new KonvaGlobal.Arrow({ points: [q.x, q.y, q.x, q.y], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12 })
    : new KonvaGlobal.Rect({ x: q.x, y: q.y, width: 0, height: 0, fill: 'rgba(26,127,55,0.25)', stroke: '#1a7f37' });
  layer.add(preview as Konva.Shape);
}

function updateDraw(p: { x: number; y: number }): void {
  if (!dragStart || !preview) return;
  const q = ensureStageContains(p, false);
  if (preview instanceof KonvaGlobal.Arrow) {
    preview.points([dragStart.x, dragStart.y, q.x, q.y]);
  } else {
    const r = normalizeRect(dragStart.x, dragStart.y, q.x, q.y);
    preview.position({ x: r.x, y: r.y });
    preview.width(r.width);
    preview.height(r.height);
  }
  layer.batchDraw();
}

function finishDraw(end: { x: number; y: number }): void {
  if (!dragStart || !preview) return;
  const start = dragStart;
  const q = ensureStageContains(end, false);
  const r = normalizeRect(start.x, start.y, q.x, q.y);
  preview.destroy();
  preview = null;
  dragStart = null;
  if (r.width < 3 || r.height < 3) return;
  if (tool === 'text') { startTextEdit(r); return; }
  const kind = tool as Exclude<Tool, 'select' | 'text'>;
  const node = kind === 'arrow'
    ? new KonvaGlobal.Arrow({ points: [start.x, start.y, q.x, q.y], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12, draggable: true })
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
  scheduleAutoSave();
}

stage.on('mousedown', () => {
  if (tool === 'select') return;
  startDraw(pointerPos());
});
// Drags starting in the grey margin outside the stage must also draw.
const wrap = document.getElementById('canvasWrap') as HTMLElement;
wrap.addEventListener('mousedown', (e) => {
  if (tool === 'select' || (holder.firstElementChild as HTMLElement).contains(e.target as Node)) return;
  startDraw(stageCoords(e));
});
window.addEventListener('mousemove', (e) => { if (dragStart && preview) updateDraw(stageCoords(e)); });
window.addEventListener('mouseup', (e) => { if (dragStart && preview) finishDraw(stageCoords(e)); });
// Ctrl-wheel zooms the stage around the cursor (clamped 25%-400%).
const zoomLabel = $('zoomLabel') as HTMLSpanElement | null;
function applyZoom(scale: number, x: number, y: number): void {
  stage.scale({ x: scale, y: scale });
  stage.position({ x, y });
  if (zoomLabel) zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  layer.batchDraw();
}
/** Fit the whole canvas into the visible viewport (never above 100%). */
function fitZoom(): void {
  const availW = Math.max(50, wrap.clientWidth - 32);
  const availH = Math.max(50, wrap.clientHeight - 32);
  const scale = Math.min(1, Math.max(0.25, availW / stage.width(), availH / stage.height()));
  applyZoom(scale, (stage.width() - stage.width() * scale) / 2, (stage.height() - stage.height() * scale) / 2);
  wrap.scrollTo(0, 0);
}
function actualSize(): void {
  applyZoom(1, 0, 0);
  wrap.scrollTo(0, 0);
}
wrap.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const p = containerCoords(e); // wheel math is in display px, before unzooming
  const oldScale = stage.scaleX();
  const newScale = Math.min(4, Math.max(0.25, oldScale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  if (newScale === oldScale) return;
  const anchor = { x: (p.x - stage.x()) / oldScale, y: (p.y - stage.y()) / oldScale };
  applyZoom(newScale, p.x - anchor.x * newScale, p.y - anchor.y * newScale);
}, { passive: false });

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
// Single-key tool shortcuts, by physical key (e.code) so Russian layout works too.
const toolKeys: Record<string, Tool> = { KeyV: 'select', KeyR: 'rect', KeyO: 'ellipse', KeyA: 'arrow', KeyB: 'blur', KeyT: 'text', KeyE: 'erase' };
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = toolKeys[e.code];
  if (t) setTool(t);
});
// Colour swatch + stroke width readout.
const swatchBar = document.querySelector<HTMLElement>('.swatchBar');
($('color') as HTMLInputElement).addEventListener('input', (e) => { if (swatchBar) swatchBar.style.background = (e.target as HTMLInputElement).value; });
const widthInput = $('width') as HTMLInputElement;
const widthValue = $('widthValue') as HTMLOutputElement;
widthInput.addEventListener('input', () => { widthValue.textContent = `${widthInput.value}px`; });
$('saveBtn').addEventListener('click', () => void saveCurrent());
$('saveAsBtn').addEventListener('click', () => void saveAs());
$('undoBtn').addEventListener('click', () => void undo());
$('redoBtn').addEventListener('click', () => void redo());
$('fitBtn').addEventListener('click', fitZoom);
$('zoom100Btn').addEventListener('click', actualSize);
refreshUndoButtons();

function exportDataUrl(): string {
  // Export at native scale: undo any Ctrl-wheel zoom, then restore it.
  const scale = stage.scaleX();
  const pos = { x: stage.x(), y: stage.y() };
  stage.scale({ x: 1, y: 1 });
  stage.position({ x: 0, y: 0 });
  const dataUrl = stage.toDataURL({ x: 0, y: 0, width: stage.width(), height: stage.height(), pixelRatio: 1 });
  stage.scale({ x: scale, y: scale });
  stage.position(pos);
  layer.batchDraw();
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

/** Saves run through a queue so overlapping triggers (auto-save, Ctrl+S, flush) never interleave. */
let saveQueue: Promise<void> = Promise.resolve();
function saveCurrent(): Promise<void> {
  if (!currentFile) return Promise.resolve();
  const file = currentFile;
  // Snapshot synchronously, at call time: the layer may show another file by
  // the time the queued write runs.
  const dataUrl = exportDataUrl();
  const items = serialize();
  stateByFile.set(file, items);
  const run = saveQueue.then(async () => {
    // The base must stay the pristine original: after a save, loadBase() returns
    // the flattened _canvas.png, and restoring that as base would duplicate
    // every annotation on top of itself.
    const base = items.find((i) => i.kind === 'base');
    if (base && !base.ref) base.src = await window.tinyshot.readOriginal(file);
    await window.tinyshot.saveEditor({ file, dataUrl, scene: JSON.stringify({ v: 1, savedAt: new Date().toISOString(), items }) });
  });
  saveQueue = run.catch(() => {}); // a failed save must not jam the queue
  return run;
}

async function saveAs(): Promise<void> {
  if (!currentFile) return;
  await window.tinyshot.saveAs({ file: currentFile, dataUrl: exportDataUrl() });
}

/** Auto-save, debounced so drags/resizes write once they settle. */
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleAutoSave(): void {
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => void saveCurrent(), 500);
}

async function loadBaseImage(dataUrl: string, isStale: () => boolean = () => false, refFile?: string): Promise<void> {
  layer.children.filter((n: Konva.Node) => n !== tr).forEach((n: Konva.Node) => n.destroy());
  tr.nodes([]);
  const img = await loadImage(dataUrl);
  if (isStale()) return;
  baseImage = img;
  const node = new KonvaGlobal.Image({ image: baseImage, x: 0, y: 0, width: baseImage.naturalWidth, height: baseImage.naturalHeight, draggable: true });
  tag(node, 'base');
  // Only a pristine original gets a ref; a flattened _canvas load must stay
  // an embedded src or its baked-in annotations would vanish on re-save.
  if (refFile) setRef(node, refOf(refFile));
  wire(node);
  layer.add(node as Konva.Shape);
  tr.moveToTop();
  fitCanvas();
}

function markActive(file: string): void {
  flowEl.querySelectorAll<HTMLImageElement>('img').forEach((img) => img.classList.toggle('active', img.title === file));
}

let openGeneration = 0;
async function openFile(file: string): Promise<void> {
  const gen = ++openGeneration;
  const isStale = (): boolean => gen !== openGeneration;
  undoStack.clear();
  refreshUndoButtons();
  if (currentFile) stateByFile.set(currentFile, serialize());
  currentFile = file;
  $('fileName').textContent = file.split(/[\\/]/).pop() ?? file;
  markActive(file);
  const saved = stateByFile.get(file);
  if (saved) {
    await restore(saved, isStale);
    return;
  }
  // Durable scene first: rebuilds separate, interactable nodes on relaunch.
  const scene = await window.tinyshot.readScene(file);
  if (isStale()) return;
  if (scene) {
    try {
      const parsed = JSON.parse(scene) as Serialized[] | { v?: number; savedAt?: string; items?: Serialized[] };
      const items = Array.isArray(parsed) ? parsed : parsed.items ?? []; // legacy bare-array scenes still load
      if (items.length) {
        stateByFile.set(file, items);
        await restore(items, isStale);
        return;
      }
    } catch { /* corrupt scene: fall through to the flattened canvas */ }
  }
  if (isStale()) return;
  // Edited canvas if one exists, else the pristine original (ref-able).
  await loadBaseImage(await window.tinyshot.loadBase(file), isStale, (await window.tinyshot.hasCanvas(file)) ? undefined : file);
}

/** Stash the current canvas, drop the canvas file, and show the original. */
async function revertToOriginal(file: string): Promise<void> {
  if (file !== currentFile) await openFile(file);
  await window.tinyshot.stashCanvas({ file, json: JSON.stringify(serialize()) });
  await window.tinyshot.deleteCanvas(file);
  stateByFile.delete(file);
  await loadBaseImage(await window.tinyshot.readOriginal(file), () => false, file);
  undoStack.clear();
  refreshUndoButtons();
  await refreshFlow();
}

/** Bring back a stashed canvas (until relaunch), replacing the current view. */
async function restoreStashed(file: string): Promise<void> {
  const json = await window.tinyshot.readStash(file);
  if (!json) return;
  if (file !== currentFile) await openFile(file);
  const items = JSON.parse(json) as Serialized[];
  stateByFile.set(file, items);
  await restore(items);
  undoStack.clear();
  refreshUndoButtons();
  await window.tinyshot.clearStash(file);
  await refreshFlow();
}

/** Move the screenshot and its canvas to scrap/; if it was open, show the next one. */
async function deleteToScrap(file: string): Promise<void> {
  await window.tinyshot.scrap(file);
  stateByFile.delete(file);
  if (file === currentFile) {
    const remaining = await window.tinyshot.listRecent(100);
    if (remaining.length) await openFile(remaining[0]);
    else { layer.removeChildren(); tr.nodes([]); fitCanvas(); }
  }
  await refreshFlow();
}

let flowMenu: HTMLDivElement | null = null;
function closeFlowMenu(): void {
  flowMenu?.remove();
  flowMenu = null;
}
async function showFlowMenu(file: string, x: number, y: number): Promise<void> {
  closeFlowMenu();
  const menu = document.createElement('div');
  menu.className = 'flowMenu';
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  const add = (label: string, fn: () => Promise<void>, danger = false): void => {
    const b = document.createElement('button');
    b.textContent = label;
    if (danger) b.className = 'danger';
    b.addEventListener('click', () => { closeFlowMenu(); void fn(); });
    menu.appendChild(b);
  };
  if (await window.tinyshot.hasStash(file)) add('Restore canvas', () => restoreStashed(file));
  add('Revert to original', () => revertToOriginal(file));
  add('Delete…', () => deleteToScrap(file), true);
  document.body.appendChild(menu);
  flowMenu = menu;
}
document.addEventListener('click', closeFlowMenu);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFlowMenu(); });

async function refreshFlow(): Promise<void> {
  const files = await window.tinyshot.listRecent(100);
  flowEl.innerHTML = '';
  for (const file of files) {
    const img = document.createElement('img');
    img.src = await window.tinyshot.loadBase(file);
    img.title = file;
    const size = settings?.flowThumbSize ?? 120;
    img.style.height = `${size}px`;
    img.style.width = `${Math.round(size * 16 / 9)}px`;
    img.classList.toggle('active', file === currentFile);
    img.addEventListener('click', () => void openFile(file));
    img.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      void showFlowMenu(file, e.clientX, e.clientY);
    });
    flowEl.appendChild(img);
  }
}

flowSize.addEventListener('input', () => {
  const size = Number(flowSize.value);
  if (settings) settings.flowThumbSize = size;
  flowEl.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    img.style.height = `${size}px`;
    img.style.width = `${Math.round(size * 16 / 9)}px`;
  });
});

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (tr.nodes().length) pushUndo();
    const sel = tr.nodes();
    sel.forEach((n: Konva.Node) => n.destroy());
    tr.nodes([]);
    fitCanvas();
    scheduleAutoSave();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'Digit0') {
    e.preventDefault();
    fitZoom();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'Digit1') {
    e.preventDefault();
    actualSize();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
    e.preventDefault();
    void undo();
  } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' && e.shiftKey || e.code === 'KeyY')) {
    e.preventDefault();
    void redo();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC') {
    // Two payloads: flattened pixels for external apps, and a draw-instruction
    // snapshot (embedded in the PNG as a chunk) for TinyShot pastes. A
    // selection copies just those nodes; otherwise the whole canvas.
    const selected = tr.nodes();
    const items = serializeNodes(selected.length ? selected : layer.children.filter((n) => n !== tr));
    const payload = currentFile
      ? JSON.stringify({
          v: 1,
          uuid: crypto.randomUUID(),
          savedAt: new Date().toISOString(),
          // The base becomes a reference to the pristine original, demoted to
          // 'paste' so it never overwrites baseImage on the target canvas.
          items: items.map((s) => (s.kind === 'base' ? { ...s, kind: 'paste' as const, ref: refOf(currentFile), src: undefined } : s)),
        })
      : undefined;
    const dataUrl = exportDataUrl();
    clipboardMem = { dataUrl, payload };
    void window.tinyshot.copyImage({ dataUrl, payload });
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV') {
    e.preventDefault();
    const p = pointerPos();
    const forcePixels = e.shiftKey; // Ctrl+Shift+V ignores the chunk
    void window.tinyshot.readClipboard().then((system) => {
      const clip = system.dataUrl || system.payload ? system : clipboardMem;
      if (!clip) return;
      if (clip.payload && !forcePixels) {
        const items = parsePayload(clip.payload);
        if (items?.length) {
          pushUndo();
          void appendItems(items, p);
          return;
        }
      }
      if (!clip.dataUrl) return;
      pushUndo();
      void loadImage(clip.dataUrl).then((img) => {
        const offCanvas = p.x < 0 || p.y < 0 || p.x > stage.width() || p.y > stage.height();
        const node = new KonvaGlobal.Image({
          image: img,
          x: offCanvas ? Math.max(0, (stage.width() - img.naturalWidth) / 2) : p.x,
          y: offCanvas ? Math.max(0, (stage.height() - img.naturalHeight) / 2) : p.y,
          width: img.naturalWidth, height: img.naturalHeight, draggable: true,
        });
        tag(node, 'paste');
        wire(node);
        layer.add(node as Konva.Shape);
        tr.moveToTop();
        tr.nodes([node]);
        fitCanvas();
        scheduleAutoSave();
      });
    });
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS' && e.shiftKey) {
    e.preventDefault();
    void saveAs();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
    e.preventDefault();
    void saveCurrent();
  }
});
const PAYLOAD_KINDS: ReadonlySet<string> = new Set(['base', 'paste', 'rect', 'ellipse', 'arrow', 'text', 'blur', 'erase']);

/** Validate a clipboard chunk payload (untrusted: any app can paste a PNG). */
function parsePayload(json: string): Serialized[] | null {
  try {
    const parsed = JSON.parse(json) as { v?: number; items?: Serialized[] };
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.items) || parsed.items.length > 10000) return null;
    for (const s of parsed.items) {
      if (!s || !PAYLOAD_KINDS.has(s.kind)) return null;
      for (const k of ['x', 'y', 'width', 'height', 'scaleX', 'scaleY'] as const) {
        if (typeof s[k] !== 'number' || !Number.isFinite(s[k])) return null;
      }
      if (s.width < 1 || s.width > 100000 || s.height < 1 || s.height > 100000 || !s.scaleX || !s.scaleY) return null;
      if (s.src !== undefined && !/^data:image\/png;base64,/.test(s.src)) return null;
      if (s.ref !== undefined && (!/^[\w-]+$/.test(s.ref.stem ?? '') || !(s.ref.dateFolder === '' || /^\d{8}$/.test(s.ref.dateFolder ?? '')))) return null;
    }
    return parsed.items;
  } catch {
    return null;
  }
}

/** Append instruction items at the pointer (bbox top-left), keeping z-order. */
async function appendItems(items: Serialized[], anchor: { x: number; y: number }): Promise<void> {
  const gen = openGeneration;
  const isStale = (): boolean => gen !== openGeneration;
  const dx = anchor.x - Math.min(...items.map((i) => i.x));
  const dy = anchor.y - Math.min(...items.map((i) => i.y));
  const added: Konva.Node[] = [];
  for (const s of items) {
    if (isStale()) return;
    const node = await rebuild({ ...s, x: s.x + dx, y: s.y + dy }, isStale);
    if (node) added.push(node);
    if (isStale()) return;
  }
  if (added.length) tr.nodes(added as Konva.Shape[]);
  fitCanvas();
  scheduleAutoSave();
}

// Flush handshake: main asks on 'close', we await the queued save, then ack.
window.tinyshot.onFlush(async () => {
  if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
  try { await saveCurrent(); } catch { /* ack regardless: a stuck flush must not block close */ }
  window.tinyshot.flushDone();
});
window.addEventListener('beforeunload', () => void saveCurrent());

window.tinyshot.onEditorInit(async (args) => {
  settings = await window.tinyshot.getSettings();
  flowSize.value = String(settings.flowThumbSize);
  await openFile(args.file);
  await refreshFlow();
});
