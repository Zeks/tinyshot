import type Konva from 'konva';
import { MAX_CANVAS_SIZE, arrowPolygonPoints, clampRectToMax, symmetricGrowth, unionBounds, unzoomPoint, zoomPoint, type Rect } from '../shared/geometry.js';
import { $, KonvaGlobal, type EditorContext, type ViewState } from './context.js';
import { kindOf } from './types.js';

const PAD = 20;

export function initViewport(ctx: EditorContext): void {
  const { stage, layer, anchorLayer, center, tr, holder, wrap, hooks, state } = ctx;

  /** Live elements only: tagged nodes on the main layer. Excludes the
   *  Transformer, draw previews, and the invisible center anchor. */
  function liveNodes(): Konva.Node[] {
    return layer.children.filter((n) => n !== tr && (n as Konva.Node & { tinyshotKind?: string }).tinyshotKind);
  }
  /** A node's rect in stage coords. Arrows need their own: Konva's
   *  `getClientRect()` expands only in Y for the arrowhead (see
   *  `arrowPolygonPoints`), so a vertical/steep arrow's head is cut off in
   *  X by every union built on it — copy crops, stage growth, clamping.
   *  Transform the shaft + head corners to stage coords and pad by the
   *  stroke half-width (a local disk of that radius maps to an ellipse
   *  whose per-axis reach is the transform's row norm). */
  function stageRect(n: Konva.Node): Rect {
    if (!(n instanceof KonvaGlobal.Arrow)) return n.getClientRect({ relativeTo: stage });
    const pts = arrowPolygonPoints(n.points(), {
      pointerLength: n.pointerLength(), pointerWidth: n.pointerWidth(),
      pointerAtEnding: n.pointerAtEnding(), pointerAtBeginning: n.pointerAtBeginning(),
    });
    if (!pts.length) return { x: 0, y: 0, width: 0, height: 0 };
    const tr = n.getAbsoluteTransform(stage);
    const m = tr.m;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const p of pts) {
      const q = tr.point(p);
      minX = Math.min(minX, q.x); minY = Math.min(minY, q.y);
      maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y);
    }
    const strokeW = n.stroke() ? (n.strokeWidth() ?? 0) : 0;
    const padX = strokeW / 2 * Math.hypot(m[0], m[2]);
    const padY = strokeW / 2 * Math.hypot(m[1], m[3]);
    return { x: minX - padX, y: minY - padY, width: maxX - minX + 2 * padX, height: maxY - minY + 2 * padY };
  }
  function unionOf(nodes: Konva.Node[]): Rect | null {
    const rects: Rect[] = [];
    for (const n of nodes) {
      const r = stageRect(n);
      if (r.width > 0 && r.height > 0) rects.push({ x: r.x, y: r.y, width: r.width, height: r.height });
    }
    return unionBounds(rects);
  }
  function liveBounds(): Rect | null {
    return unionOf(liveNodes());
  }
  function liveBoundsFor(nodes: Konva.Node[]): Rect | null {
    return unionOf(nodes);
  }

  /** Stage size in stage coords (the container is coord size x zoom). */
  function coordSize(): { width: number; height: number } {
    return { width: stage.width() / stage.scaleX(), height: stage.height() / stage.scaleY() };
  }
  /** Resize the container for a stage-coord size at the current zoom. */
  function setStageSize(width: number, height: number): void {
    stage.width(Math.round(width * stage.scaleX()));
    stage.height(Math.round(height * stage.scaleY()));
  }
  /** Shift every live node (except `exclude`) and the anchor by (dx, dy).
   *  stage.position is deliberately NOT touched: the container is coord
   *  size x zoom, so growing it symmetrically keeps the anchor at the
   *  container center by itself. Counter-shifting stage.position here
   *  drives it negative on left/up growth, and the node then only reaches
   *  coord PAD when the pointer is outside the container (invisible). */
  function shiftAll(dx: number, dy: number, exclude?: Konva.Node): void {
    for (const n of liveNodes()) if (n !== exclude) n.position({ x: n.x() + dx, y: n.y() + dy });
    center.position({ x: center.x() + dx, y: center.y() + dy });
  }

  /** Grow the stage symmetrically around the anchor so `union` sits at least
   *  PAD inside it. Every live node (except `exclude`, whose caller shifts it
   *  itself) and the anchor shift by the overflow, so the anchor stays at the
   *  stage center and relative positions are unchanged. */
  function expandBy(union: Rect, exclude?: Konva.Node): { dx: number; dy: number } {
    const { width, height } = coordSize();
    const g = symmetricGrowth(union, width, height, PAD);
    if (!g.dx && !g.dy) return { dx: 0, dy: 0 };
    shiftAll(g.dx, g.dy, exclude);
    setStageSize(g.width, g.height);
    layer.batchDraw();
    anchorLayer.batchDraw();
    return { dx: g.dx, dy: g.dy };
  }

  /** Keep the anchor at the stage center and grow (never shrink) so all live
   *  items sit inside. Shrinking is Ctrl+C's job: it crops to liveBounds. */
  function fitCanvas(): void {
    const { width, height } = coordSize();
    const dx = width / 2 - center.x();
    const dy = height / 2 - center.y();
    if (dx || dy) {
      shiftAll(dx, dy);
      layer.batchDraw();
      anchorLayer.batchDraw();
    }
    const union = liveBounds();
    if (union) expandBy(union);
    clampNodes();
  }

  /** Clamp every live node's borders inside the MAX_CANVAS_SIZE square
   *  (resize moves: the node itself may have been placed past the limit). */
  function clampNodes(): void {
    for (const n of liveNodes()) {
      const r = stageRect(n);
      if (r.width <= 0 || r.height <= 0) continue;
      const c = clampRectToMax(r);
      if (c.x !== r.x || c.y !== r.y) n.position({ x: n.x() + (c.x - r.x), y: n.y() + (c.y - r.y) });
    }
    layer.batchDraw();
  }

  /** Live, during a drag/resize: grow the stage to the union of ALL live
   *  nodes (the dragged one is already placed when this fires), capped at
   *  MAX_CANVAS_SIZE, then clamp borders back inside it. */
  function growCanvas(): void {
    const union = liveBounds();
    if (union) expandBy(union);
    clampNodes();
    hooks.scheduleFlowThumb();
  }

  /** dragBoundFunc: grow the stage symmetrically for the union as it would be
   *  at `pos`, shifting every OTHER live node and returning the shifted
   *  position for this node. The dragged node must NOT be shifted here:
   *  Konva skips setAbsolutePosition when the returned position equals
   *  _lastPos, so a handler-side shift of it would accumulate. No pinning:
   *  the node follows the pointer and the stage grows around the anchor. */
  function boundDrag(node: Konva.Node, pos: { x: number; y: number }): { x: number; y: number } {
    // `pos` is absolute (display) coords; convert to local for the union
    // math, and return (local + growth) converted back to absolute, so
    // Konva's setAbsolutePosition lands the node at local + growth.
    const local = { x: (pos.x - stage.x()) / stage.scaleX(), y: (pos.y - stage.y()) / stage.scaleY() };
    const rects: Rect[] = [];
    for (const n of liveNodes()) {
      const r = stageRect(n);
      if (r.width <= 0 || r.height <= 0) continue;
      rects.push(n === node
        ? { x: r.x + (local.x - node.x()), y: r.y + (local.y - node.y()), width: r.width, height: r.height }
        : { x: r.x, y: r.y, width: r.width, height: r.height });
    }
    const union = unionBounds(rects);
    if (!union) return pos;
    const oldPos = { x: stage.x(), y: stage.y() };
    const { dx, dy } = expandBy(union, node);
    // Keep the node glued to the pointer: counter-shift stage.position by
    // the growth, so local+growth displays where the pointer is. Clamp the
    // position at 0: if compensation would go negative, absorb it with
    // extra symmetric growth of the other nodes and land the dragged node
    // at its unshifted local position (still inside, at the container edge).
    // Returning `pos` (absolute) lands the node at local + growth once
    // Konva converts with the counter-shifted stage position.
    const ret = pos;
    // Clamp at -PAD*zoom, not 0: coord PAD then displays exactly at the
    // container edge, and dragmove's growCanvas cannot re-grow for it.
    let nx = oldPos.x - dx * stage.scaleX();
    let ny = oldPos.y - dy * stage.scaleY();
    if (nx < -PAD * stage.scaleX()) {
      const k = Math.min((-PAD * stage.scaleX() - nx) / stage.scaleX(), Math.max(0, (MAX_CANVAS_SIZE - coordSize().width) / 2));
      for (const n of liveNodes()) if (n !== node) n.position({ x: n.x() + k, y: n.y() });
      center.position({ x: center.x() + k, y: center.y() });
      const cs = coordSize();
      setStageSize(cs.width + 2 * k, cs.height);
      nx += k * stage.scaleX();
    }
    if (ny < -PAD * stage.scaleY()) {
      const k = Math.min((-PAD * stage.scaleY() - ny) / stage.scaleY(), Math.max(0, (MAX_CANVAS_SIZE - coordSize().height) / 2));
      for (const n of liveNodes()) if (n !== node) n.position({ x: n.x(), y: n.y() + k });
      center.position({ x: center.x(), y: center.y() + k });
      const cs = coordSize();
      setStageSize(cs.width, cs.height + 2 * k);
      ny += k * stage.scaleY();
    }
    stage.position({ x: nx, y: ny });
    // Physical limit: once the stage is capped, growth alone cannot keep the
    // node inside — clamp its borders to the MAX_CANVAS_SIZE square, and
    // convert the clamped local position back to absolute coords.
    const r = stageRect(node);
    const retLocal = { x: (ret.x - stage.x()) / stage.scaleX(), y: (ret.y - stage.y()) / stage.scaleY() };
    const at = { x: r.x + (retLocal.x - node.x()), y: r.y + (retLocal.y - node.y()), width: r.width, height: r.height };
    const c = clampRectToMax(at);
    return {
      x: (retLocal.x + (c.x - at.x)) * stage.scaleX() + stage.x(),
      y: (retLocal.y + (c.y - at.y)) * stage.scaleY() + stage.y(),
    };
  }

  /** Grow the canvas symmetrically so `p` is inside it. Left/above growth
   *  only shifts when `shift` (draw start); the returned point is shifted
   *  along with everything else. */
  function ensureStageContains(p: { x: number; y: number }, shift: boolean): { x: number; y: number } {
    const { width, height } = coordSize();
    const dx = Math.min(Math.max(shift ? PAD - p.x : 0, p.x + PAD - width, 0), Math.max(0, (MAX_CANVAS_SIZE - width) / 2));
    const dy = Math.min(Math.max(shift ? PAD - p.y : 0, p.y + PAD - height, 0), Math.max(0, (MAX_CANVAS_SIZE - height) / 2));
    if (!dx && !dy) return p;
    shiftAll(dx, dy);
    setStageSize(width + 2 * dx, height + 2 * dy);
    layer.batchDraw();
    anchorLayer.batchDraw();
    return { x: p.x + dx, y: p.y + dy };
  }

  /** Undo the stage zoom (position + scale) so display px become stage coords. */
  function unzoom(p: { x: number; y: number }): { x: number; y: number } {
    return unzoomPoint(p, { x: stage.x(), y: stage.y() }, stage.scaleX());
  }
  function zoom(p: { x: number; y: number }): { x: number; y: number } {
    return zoomPoint(p, { x: stage.x(), y: stage.y() }, stage.scaleX());
  }
  function pointerPos(): { x: number; y: number } {
    const p = stage.getPointerPosition();
    return p ? unzoom(p) : { x: 0, y: 0 };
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


  function applyZoom(scale: number, x: number, y: number): void {
    const { width, height } = coordSize(); // capture before changing the zoom
    stage.scale({ x: scale, y: scale });
    setStageSize(width, height); // container = coord size x zoom, so the whole stage stays visible
    stage.position({ x, y });
    const zoomLabel = $('zoomLabel') as HTMLSpanElement | null;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    layer.batchDraw();
  }
  /** Fit the whole canvas into the visible viewport (never above 100%). */
  function fitZoom(): void {
    const availW = Math.max(50, wrap.clientWidth - 32);
    const availH = Math.max(50, wrap.clientHeight - 32);
    const { width, height } = coordSize();
    const scale = Math.min(1, Math.max(0.25, Math.min(availW / width, availH / height)));
    applyZoom(scale, 0, 0);
    wrap.scrollTo(0, 0);
  }
  /** Fit the screenshot itself (live bounds, not the 1.5x stage) into the
   *  visible viewport, as large as possible without exceeding 100%, and
   *  centre it. Fresh captures only (Q79). */
  function fitScreenshot(): void {
    const bounds = liveBounds();
    if (!bounds) { fitZoom(); return; }
    const availW = Math.max(50, wrap.clientWidth - 32);
    const availH = Math.max(50, wrap.clientHeight - 32);
    const scale = Math.min(1, Math.max(0.25, Math.min(availW / bounds.width, availH / bounds.height)));
    // On an axis where the stage container is smaller than the viewport,
    // scroll cannot centre it (scroll clamps at 0): centre with a stage
    // position offset instead, measured from the anchor's client position
    // (wrap padding makes a clientWidth/2 guess wrong). Scrollable axes
    // are centred by scroll below.
    const { width, height } = coordSize();
    applyZoom(scale, 0, 0);
    wrap.scrollTo(0, 0);
    const rc = (holder.firstElementChild as HTMLElement).getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    let nx = stage.x();
    let ny = stage.y();
    if (width * scale < wrap.clientWidth) nx += (wr.left + wrap.clientWidth / 2) - (rc.left + stage.x() + center.x() * scale);
    if (height * scale < wrap.clientHeight) ny += (wr.top + wrap.clientHeight / 2) - (rc.top + stage.y() + center.y() * scale);
    if (nx !== stage.x() || ny !== stage.y()) applyZoom(scale, nx, ny);
    // The base is centred on the anchor, so centring the anchor centres it.
    centerInViewport();
  }
  function actualSize(): void {
    applyZoom(1, 0, 0);
    wrap.scrollTo(0, 0);
  }

  /** Pan + zoom as currently shown: stage scale/position and wrap scroll. */
  function captureView(): ViewState {
    return { scale: stage.scaleX(), x: stage.x(), y: stage.y(), scrollLeft: wrap.scrollLeft, scrollTop: wrap.scrollTop };
  }
  function restoreView(view: ViewState): void {
    applyZoom(view.scale, view.x, view.y);
    wrap.scrollTo(view.scrollLeft, view.scrollTop);
  }
  /** Scroll the wrap so the stage center (the anchor) sits in the middle of
   *  the visible viewport, at whatever zoom is currently applied. */
  function centerInViewport(): void {
    const rc = (holder.firstElementChild as HTMLElement).getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    const cx = rc.left + stage.x() + center.x() * stage.scaleX();
    const cy = rc.top + stage.y() + center.y() * stage.scaleY();
    wrap.scrollLeft += cx - (wr.left + wrap.clientWidth / 2);
    wrap.scrollTop += cy - (wr.top + wrap.clientHeight / 2);
  }

  /** Export at native scale: undo any Ctrl-wheel zoom, then restore it.
   *  With `crop` (Ctrl+C / save), export only that rect of stage coords —
   *  the live-element bounding box, anchor excluded — not the whole stage. */
  function exportDataUrl(crop?: Rect): string {
    const { width, height } = coordSize();
    // Snap the crop outward to whole pixels, clamped to the stage: a
    // fractional origin/size (sub-pixel drags, zoomed stage) makes Konva
    // truncate the canvas width/height and shave the last row/column.
    const raw = crop ?? { x: 0, y: 0, width, height };
    const x = Math.max(0, Math.floor(raw.x));
    const y = Math.max(0, Math.floor(raw.y));
    const region: Rect = {
      x, y,
      width: Math.max(1, Math.min(width, Math.ceil(raw.x + raw.width)) - x),
      height: Math.max(1, Math.min(height, Math.ceil(raw.y + raw.height)) - y),
    };
    const scale = stage.scaleX();
    const pos = { x: stage.x(), y: stage.y() };
    stage.scale({ x: 1, y: 1 });
    setStageSize(width, height);
    stage.position({ x: 0, y: 0 });
    const dataUrl = stage.toDataURL({ x: region.x, y: region.y, width: region.width, height: region.height, pixelRatio: 1 });
    stage.scale({ x: scale, y: scale });
    setStageSize(width, height);
    stage.position(pos);
    layer.batchDraw();
    const eraseRects = layer.children
      .filter((n: Konva.Node) => n !== tr && kindOf(n) === 'erase')
      .map((n: Konva.Node) => stageRect(n));
    if (eraseRects.length === 0) return dataUrl;
    const img = new Image();
    img.src = dataUrl;
    const c = document.createElement('canvas');
    c.width = region.width;
    c.height = region.height;
    const ctx2d = c.getContext('2d')!;
    ctx2d.drawImage(img, 0, 0);
    for (const r of eraseRects) ctx2d.clearRect(r.x - region.x, r.y - region.y, r.width, r.height);
    return c.toDataURL('image/png');
  }

  hooks.unzoom = unzoom;
  hooks.zoom = zoom;
  hooks.pointerPos = pointerPos;
  hooks.containerCoords = containerCoords;
  hooks.stageCoords = stageCoords;
  hooks.fitCanvas = fitCanvas;
  hooks.growCanvas = growCanvas;
  hooks.liveBounds = liveBounds;
  hooks.liveBoundsFor = liveBoundsFor;
  hooks.stageRect = stageRect;
  hooks.boundDrag = boundDrag;
  hooks.ensureStageContains = ensureStageContains;
  hooks.coordSize = coordSize;
  hooks.setStageSize = setStageSize;
  hooks.applyZoom = applyZoom;
  hooks.fitZoom = fitZoom;
  hooks.fitScreenshot = fitScreenshot;
  hooks.actualSize = actualSize;
  hooks.captureView = captureView;
  hooks.restoreView = restoreView;
  hooks.centerInViewport = centerInViewport;
  hooks.exportDataUrl = exportDataUrl;

  // Ctrl-wheel zooms the stage around the cursor (clamped 25%-400%).
  wrap.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const p = containerCoords(e); // wheel math is in display px, before unzooming
    const oldScale = stage.scaleX();
    const newScale = Math.min(4, Math.max(0.25, oldScale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    if (newScale === oldScale) return;
    // Stage point under the cursor, in stage coords.
    const pt = { x: (p.x - stage.x()) / oldScale, y: (p.y - stage.y()) / oldScale };
    // stage.position stays 0: the container is coord size x zoom, so any
    // non-zero position shifts content and clips the opposite edge (the
    // base falls off the checkerboard). Keep the cursor point fixed by
    // scrolling the wrap instead (clamped when the stage fits).
    applyZoom(newScale, 0, 0);
    const rc = (holder.firstElementChild as HTMLElement).getBoundingClientRect();
    wrap.scrollLeft += rc.left + pt.x * newScale - e.clientX;
    wrap.scrollTop += rc.top + pt.y * newScale - e.clientY;
  }, { passive: false });

  // Shift-drag pans the canvas: grab-style, the stage follows the cursor.
  // Capture phase + stopPropagation, so Konva node drags, draw tools and
  // Ctrl rubber-band selection never start.
  let pan: { x: number; y: number; scrollLeft: number; scrollTop: number } | null = null;
  wrap.addEventListener('mousedown', (e) => {
    if (!e.shiftKey || e.button !== 0) return;
    pan = { x: e.clientX, y: e.clientY, scrollLeft: wrap.scrollLeft, scrollTop: wrap.scrollTop };
    wrap.style.cursor = 'grabbing';
    e.preventDefault();
    e.stopPropagation();
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!pan) return;
    wrap.scrollLeft = pan.scrollLeft - (e.clientX - pan.x);
    wrap.scrollTop = pan.scrollTop - (e.clientY - pan.y);
    e.preventDefault();
  }, true);
  window.addEventListener('mouseup', (e) => {
    if (!pan) return;
    pan = null;
    wrap.style.cursor = '';
    state.suppressClick = true; // the click after a pan must not clear the selection
    e.preventDefault();
    e.stopPropagation();
  }, true);
  // Grab cursor while Shift is held over the canvas.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift' && (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'TEXTAREA') wrap.style.cursor = 'grab';
  });
  window.addEventListener('keyup', (e) => { if (e.key === 'Shift') wrap.style.cursor = ''; });
}
export type { KonvaGlobal };

