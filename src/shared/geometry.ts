export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Container (display) px -> stage coords: undo the stage's position + uniform zoom scale. */
export function unzoomPoint(p: Point, offset: Point, scale: number): Point {
  return { x: (p.x - offset.x) / scale, y: (p.y - offset.y) / scale };
}

/** Stage coords -> container (display) px: apply the stage's position + uniform zoom scale. */
export function zoomPoint(p: Point, offset: Point, scale: number): Point {
  return { x: p.x * scale + offset.x, y: p.y * scale + offset.y };
}

/** Map a rect drawn in overlay viewport (CSS) px to display (DIP) px.
 *  The overlay window is supposed to cover the full display bounds, but
 *  Windows clamps a freshly-created window to the work area (taskbar
 *  strip), squashing the snapshot into a shorter viewport. A drag that
 *  looks right on the squashed snapshot then crops short at the bottom
 *  when its viewport coords are used as display coords. Scaling by
 *  display/viewport per axis keeps the crop under the highlight. */
export function scaleRectToDisplay(rect: Rect, displayWidth: number, displayHeight: number, viewWidth: number, viewHeight: number): Rect {
  const sx = viewWidth > 0 && displayWidth > 0 ? displayWidth / viewWidth : 1;
  const sy = viewHeight > 0 && displayHeight > 0 ? displayHeight / viewHeight : 1;
  return { x: rect.x * sx, y: rect.y * sy, width: rect.width * sx, height: rect.height * sy };
}

/** Inverse of scaleRectToDisplay: a rect in virtual-screen (DIP) coords to
 *  overlay viewport px, for a window on the display at `origin`. */
export function windowRectToViewport(rect: Rect, origin: Point, displayWidth: number, displayHeight: number, viewWidth: number, viewHeight: number): Rect {
  const sx = displayWidth > 0 && viewWidth > 0 ? viewWidth / displayWidth : 1;
  const sy = displayHeight > 0 && viewHeight > 0 ? viewHeight / displayHeight : 1;
  return { x: (rect.x - origin.x) * sx, y: (rect.y - origin.y) * sy, width: rect.width * sx, height: rect.height * sy };
}

/** Whether (x, y) is inside rect, right/bottom edges exclusive. */
export function rectContains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

/** Normalize a drag from (x1,y1) to (x2,y2) into a positive-size rect. */
export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

/** Font size for a text area dragged to the given height: matched to the height, min 8px. */
export function textFontSize(height: number): number {
  return Math.max(8, Math.round(height));
}

/** Physical canvas limit: the stage is at most this many px square, and no
 *  live element's borders may cross it. Single source of truth — change this
 *  one number to try another cap. */
export const MAX_CANVAS_SIZE = 6000;

/** Smallest initial canvas dimension: a tiny screenshot still opens on a
 *  roomy 1500px canvas, not one barely bigger than itself. */
export const MIN_CANVAS_SIZE = 1500;

/** Initial stage for a screenshot: 1.5x its size per dimension, clamped to
 *  [MIN_CANVAS_SIZE, MAX_CANVAS_SIZE], screenshot centered. */
export function initialStageSize(width: number, height: number, factor = 1.5): { width: number; height: number } {
  const clamp = (v: number): number => Math.max(MIN_CANVAS_SIZE, Math.min(v, MAX_CANVAS_SIZE));
  return { width: clamp(width * factor), height: clamp(height * factor) };
}

/** Position that centers a `width` x `height` item inside a stage of the given size. */
export function centeredPosition(stageWidth: number, stageHeight: number, width: number, height: number): { x: number; y: number } {
  return { x: (stageWidth - width) / 2, y: (stageHeight - height) / 2 };
}

/** Symmetric growth needed to keep `union` at least `pad` inside a stage of the
 *  given size. The stage grows by twice the overflow on each axis and every
 *  node (anchor included) shifts by the overflow, so the anchor stays at the
 *  stage center and no item is pinned. Growth is capped so the stage never
 *  exceeds `maxSize` square. */
export function symmetricGrowth(union: Rect, stageWidth: number, stageHeight: number, pad = 20, maxSize = MAX_CANVAS_SIZE): { dx: number; dy: number; width: number; height: number } {
  const dx = Math.min(Math.max(pad - union.x, union.x + union.width + pad - stageWidth, 0), Math.max(0, (maxSize - stageWidth) / 2));
  const dy = Math.min(Math.max(pad - union.y, union.y + union.height + pad - stageHeight, 0), Math.max(0, (maxSize - stageHeight) / 2));
  return { dx, dy, width: stageWidth + 2 * dx, height: stageHeight + 2 * dy };
}

/** Clamp a rect's origin so its borders stay inside a `maxSize` square. */
export function clampRectToMax(r: Rect, maxSize = MAX_CANVAS_SIZE): { x: number; y: number } {
  return {
    x: Math.min(Math.max(r.x, 0), Math.max(0, maxSize - r.width)),
    y: Math.min(Math.max(r.y, 0), Math.max(0, maxSize - r.height)),
  };
}

export interface ArrowHead {
  pointerLength?: number;
  pointerWidth?: number;
  pointerAtEnding?: boolean;
  pointerAtBeginning?: boolean;
}

/** Shaft points plus the arrowhead base corners, in the arrow's local coords.
 *  Konva's `Arrow.getSelfRect()` only ever expands the rect in Y (by
 *  `pointerWidth / 2`), so a vertical or steep arrow's head sticks out in X
 *  beyond `getClientRect()` and gets cut off by any crop built on it. The
 *  head is a triangle from the tip back along the last (or first) segment,
 *  widened `pointerWidth` across the segment's perpendicular, so its base
 *  corners are the only extra points a true bounding box needs. */
export function arrowPolygonPoints(points: number[], head: ArrowHead = {}): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) pts.push({ x: points[i], y: points[i + 1] });
  if (pts.length < 2) return pts;
  const length = head.pointerLength ?? 10;
  const width = head.pointerWidth ?? 10;
  const addHead = (tip: Point, dir: Point): void => {
    const len = Math.hypot(dir.x, dir.y);
    if (!len || !length) return;
    const unit = { x: dir.x / len, y: dir.y / len };
    const base = { x: tip.x - unit.x * length, y: tip.y - unit.y * length };
    const perp = { x: -unit.y, y: unit.x };
    pts.push({ x: base.x + perp.x * width / 2, y: base.y + perp.y * width / 2 });
    pts.push({ x: base.x - perp.x * width / 2, y: base.y - perp.y * width / 2 });
  };
  if (head.pointerAtEnding ?? true) addHead(pts[pts.length - 1], { x: pts[pts.length - 1].x - pts[pts.length - 2].x, y: pts[pts.length - 1].y - pts[pts.length - 2].y });
  if (head.pointerAtBeginning) addHead(pts[0], { x: pts[1].x - pts[0].x, y: pts[1].y - pts[0].y });
  return pts;
}

/** Union (bounding box) of rects, or null when empty. */
export function unionBounds(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
