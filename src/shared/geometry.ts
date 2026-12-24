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

/** Stage size for a union that will be shifted so its origin is at least `pad`.
 *  The size must include the union's offset: a union at x=320 is not a 440-wide
 *  stage, it is a 320+width+pad one, or the item's right/bottom is clipped. */
export function stageSizeFor(union: Rect, pad = 20, min = 200): { width: number; height: number } {
  const ox = union.x < pad ? pad : union.x;
  const oy = union.y < pad ? pad : union.y;
  return { width: Math.max(min, ox + union.width + pad), height: Math.max(min, oy + union.height + pad) };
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
