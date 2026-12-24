import type Konva from 'konva';
import { stageSizeFor, unionBounds, unzoomPoint, zoomPoint, type Rect } from '../shared/geometry.js';
import { $, KonvaGlobal, type EditorContext } from './context.js';
import { kindOf } from './types.js';

export function initViewport(ctx: EditorContext): void {
  const { stage, layer, tr, holder, wrap, hooks } = ctx;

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
      const dx = union.x < PAD ? PAD - union.x : 0;
      const dy = union.y < PAD ? PAD - union.y : 0;
      for (const n of nodes) n.position({ x: n.x() + dx, y: n.y() + dy });
      layer.batchDraw();
    }
    const size = stageSizeFor(union, PAD);
    stage.width(size.width);
    stage.height(size.height);
    layer.batchDraw();
  }

  /** Grow the stage (right/bottom only) so the union of ALL nodes is inside it.
   *  Live, during a drag: dragging left/up shifts the *other* nodes right/down
   *  (boundDrag), so growing only to the dragged node's far edge leaves those
   *  shifted nodes clipped off the right/bottom until release. */
  function growToUnion(): void {
    const rects: Rect[] = [];
    for (const n of layer.children) {
      if (n === tr) continue;
      const r = n.getClientRect({ relativeTo: stage });
      if (r.width > 0 && r.height > 0) rects.push({ x: r.x, y: r.y, width: r.width, height: r.height });
    }
    const union = unionBounds(rects);
    if (!union) return;
    const PAD = 20;
    stage.width(Math.max(stage.width(), union.x + union.width + PAD));
    stage.height(Math.max(stage.height(), union.y + union.height + PAD));
    layer.batchDraw();
  }

  /** dragBoundFunc: keep the dragged node's client rect at >= PAD by shifting
   *  every OTHER node and returning the shifted position for this node, so
   *  dragging left/up expands the canvas instead of clipping. The dragged
   *  node itself must NOT be shifted here: Konva skips setAbsolutePosition
   *  when the returned position equals _lastPos, so a handler-side shift of
   *  the dragged node would accumulate instead of being overwritten. */
  function boundDrag(node: Konva.Node, pos: { x: number; y: number }): { x: number; y: number } {
    const PAD = 20;
    const r = node.getClientRect({ relativeTo: stage });
    const px = r.x + (pos.x - node.x());
    const py = r.y + (pos.y - node.y());
    const dx = px < PAD ? PAD - px : 0;
    const dy = py < PAD ? PAD - py : 0;
    if (!dx && !dy) return pos;
    for (const n of layer.children) if (n !== tr && n !== node) n.position({ x: n.x() + dx, y: n.y() + dy });
    layer.batchDraw();
    return { x: pos.x + dx, y: pos.y + dy };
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

  function applyZoom(scale: number, x: number, y: number): void {
    stage.scale({ x: scale, y: scale });
    stage.position({ x, y });
    const zoomLabel = $('zoomLabel') as HTMLSpanElement | null;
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
    const ctx2d = c.getContext('2d')!;
    ctx2d.drawImage(img, 0, 0);
    for (const r of eraseRects) ctx2d.clearRect(r.x, r.y, r.width, r.height);
    return c.toDataURL('image/png');
  }

  hooks.unzoom = unzoom;
  hooks.zoom = zoom;
  hooks.pointerPos = pointerPos;
  hooks.containerCoords = containerCoords;
  hooks.stageCoords = stageCoords;
  hooks.fitCanvas = fitCanvas;
  hooks.growToUnion = growToUnion;
  hooks.boundDrag = boundDrag;
  hooks.ensureStageContains = ensureStageContains;
  hooks.applyZoom = applyZoom;
  hooks.fitZoom = fitZoom;
  hooks.actualSize = actualSize;
  hooks.exportDataUrl = exportDataUrl;

  // Ctrl-wheel zooms the stage around the cursor (clamped 25%-400%).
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
}
export type { KonvaGlobal };

