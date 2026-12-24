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

/** Initial stage for a screenshot: at least 3x its size, screenshot centered. */
export function initialStageSize(width: number, height: number, factor = 3): { width: number; height: number } {
  return { width: width * factor, height: height * factor };
}

/** Position that centers a `width` x `height` item inside a stage of the given size. */
export function centeredPosition(stageWidth: number, stageHeight: number, width: number, height: number): { x: number; y: number } {
  return { x: (stageWidth - width) / 2, y: (stageHeight - height) / 2 };
}

/** Symmetric growth needed to keep `union` at least `pad` inside a stage of the
 *  given size. The stage grows by twice the overflow on each axis and every
 *  node (anchor included) shifts by the overflow, so the anchor stays at the
 *  stage center and no item is pinned. */
export function symmetricGrowth(union: Rect, stageWidth: number, stageHeight: number, pad = 20): { dx: number; dy: number; width: number; height: number } {
  const dx = Math.max(pad - union.x, union.x + union.width + pad - stageWidth, 0);
  const dy = Math.max(pad - union.y, union.y + union.height + pad - stageHeight, 0);
  return { dx, dy, width: stageWidth + 2 * dx, height: stageHeight + 2 * dy };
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
