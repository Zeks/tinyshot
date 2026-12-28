import { describe, expect, it } from 'vitest';
import { MAX_CANVAS_SIZE, MIN_CANVAS_SIZE, arrowPolygonPoints, centeredPosition, clampRectToMax, initialStageSize, normalizeRect, rectContains, scaleRectToDisplay, symmetricGrowth, textFontSize, unionBounds, unzoomPoint, windowRectToViewport, zoomPoint } from '../src/shared/geometry';

describe('normalizeRect', () => {
  it('normalizes a down-right drag', () => {
    expect(normalizeRect(10, 20, 110, 70)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  });
  it('normalizes an up-left drag', () => {
    expect(normalizeRect(110, 70, 10, 20)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  });
});

describe('scaleRectToDisplay', () => {
  it('is identity when the window covers the full display bounds', () => {
    expect(scaleRectToDisplay({ x: 100, y: 100, width: 400, height: 300 }, 1920, 1080, 1920, 1080)).toEqual({ x: 100, y: 100, width: 400, height: 300 });
  });
  it('stretches a drag drawn on a work-area-clamped (48px short) window back to display px', () => {
    // 1920x1080 display, window clamped to 1920x1032 (taskbar at the
    // bottom, so only Y is squashed): a 100,100 -> 500,400 drag in
    // viewport px is 100*1080/1032 .. 400*1080/1032 in display px.
    const r = scaleRectToDisplay({ x: 100, y: 100, width: 400, height: 300 }, 1920, 1080, 1920, 1032);
    expect(r.x).toBe(100);
    expect(r.y).toBeCloseTo(104.65, 1);
    expect(r.width).toBe(400);
    expect(r.height).toBeCloseTo(313.95, 1);
  });
  it('is identity for unknown display size or zero viewport', () => {
    expect(scaleRectToDisplay({ x: 1, y: 2, width: 3, height: 4 }, 0, 0, 1920, 1080)).toEqual({ x: 1, y: 2, width: 3, height: 4 });
    expect(scaleRectToDisplay({ x: 1, y: 2, width: 3, height: 4 }, 1920, 1080, 0, 0)).toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });
});

describe('windowRectToViewport / rectContains', () => {
  it('is identity on the primary display at full bounds', () => {
    expect(windowRectToViewport({ x: 100, y: 100, width: 400, height: 300 }, { x: 0, y: 0 }, 1920, 1080, 1920, 1080)).toEqual({ x: 100, y: 100, width: 400, height: 300 });
  });
  it('subtracts the display origin on a secondary display', () => {
    expect(windowRectToViewport({ x: -2560, y: 100, width: 400, height: 300 }, { x: -2560, y: 0 }, 1920, 1080, 1920, 1080)).toEqual({ x: 0, y: 100, width: 400, height: 300 });
  });
  it('round-trips with scaleRectToDisplay on a squashed window', () => {
    const local = windowRectToViewport({ x: 100, y: 100, width: 400, height: 300 }, { x: 0, y: 0 }, 1920, 1080, 1920, 1032);
    const back = scaleRectToDisplay(local, 1920, 1080, 1920, 1032);
    expect(back.x).toBeCloseTo(100, 6); expect(back.y).toBeCloseTo(100, 6);
    expect(back.width).toBeCloseTo(400, 6); expect(back.height).toBeCloseTo(300, 6);
  });
  it('contains points, right/bottom edges exclusive', () => {
    expect(rectContains({ x: 10, y: 10, width: 100, height: 50 }, 10, 10)).toBe(true);
    expect(rectContains({ x: 10, y: 10, width: 100, height: 50 }, 110, 60)).toBe(false);
    expect(rectContains({ x: 10, y: 10, width: 100, height: 50 }, 9, 10)).toBe(false);
  });
});

describe('textFontSize', () => {
  it('matches the dragged height', () => {
    expect(textFontSize(40)).toBe(40);
    expect(textFontSize(120)).toBe(120);
  });
  it('floors tiny drags at 8px', () => {
    expect(textFontSize(3)).toBe(8);
    expect(textFontSize(0)).toBe(8);
  });
});

describe('unzoomPoint / zoomPoint', () => {
  it('is identity at 100% zoom with no offset', () => {
    expect(unzoomPoint({ x: 50, y: 30 }, { x: 0, y: 0 }, 1)).toEqual({ x: 50, y: 30 });
    expect(zoomPoint({ x: 50, y: 30 }, { x: 0, y: 0 }, 1)).toEqual({ x: 50, y: 30 });
  });
  it('undoes a 200% zoom around an offset stage', () => {
    expect(unzoomPoint({ x: 150, y: 100 }, { x: 100, y: 50 }, 2)).toEqual({ x: 25, y: 25 });
  });
  it('round-trips through zoomPoint', () => {
    const p = { x: 25, y: 25 };
    expect(unzoomPoint(zoomPoint(p, { x: 100, y: 50 }, 2), { x: 100, y: 50 }, 2)).toEqual(p);
  });
  it('handles zooming out below 100%', () => {
    expect(unzoomPoint({ x: 60, y: 40 }, { x: 10, y: 10 }, 0.5)).toEqual({ x: 100, y: 60 });
  });
});

describe('initialStageSize / centeredPosition', () => {
  it('sizes the stage at 1.5x, floored at MIN_CANVAS_SIZE, and centers the screenshot', () => {
    expect(initialStageSize(400, 200)).toEqual({ width: 1500, height: 1500 });
    expect(centeredPosition(1500, 1500, 400, 200)).toEqual({ x: 550, y: 650 });
    expect(initialStageSize(2000, 1000)).toEqual({ width: 3000, height: 1500 });
    expect(MIN_CANVAS_SIZE).toBe(1500);
  });
  it('caps the initial stage at MAX_CANVAS_SIZE', () => {
    expect(initialStageSize(5000, 5000)).toEqual({ width: MAX_CANVAS_SIZE, height: MAX_CANVAS_SIZE });
    expect(MAX_CANVAS_SIZE).toBe(6000);
  });
});

describe('symmetricGrowth', () => {
  it('does not grow a union already padded inside the stage', () => {
    expect(symmetricGrowth({ x: 400, y: 200, width: 400, height: 200 }, 1200, 600)).toEqual({ dx: 0, dy: 0, width: 1200, height: 600 });
  });
  it('grows twice the left overflow and shifts by the overflow', () => {
    expect(symmetricGrowth({ x: -30, y: 100, width: 100, height: 50 }, 1200, 600)).toEqual({ dx: 50, dy: 0, width: 1300, height: 600 });
  });
  it('grows twice the right/bottom overflow', () => {
    expect(symmetricGrowth({ x: 900, y: 500, width: 400, height: 200 }, 1200, 600)).toEqual({ dx: 120, dy: 120, width: 1440, height: 840 });
  });
  it('uses the larger overflow per axis when both sides exceed', () => {
    expect(symmetricGrowth({ x: -10, y: 20, width: 1300, height: 100 }, 1200, 600)).toEqual({ dx: 110, dy: 0, width: 1420, height: 600 });
  });
  it('never grows the stage past MAX_CANVAS_SIZE', () => {
    expect(symmetricGrowth({ x: 5900, y: 5900, width: 400, height: 200 }, 5900, 5900)).toEqual({ dx: 50, dy: 50, width: 6000, height: 6000 });
    expect(symmetricGrowth({ x: -100, y: -100, width: 100, height: 100 }, 6000, 6000)).toEqual({ dx: 0, dy: 0, width: 6000, height: 6000 });
  });
});

describe('clampRectToMax', () => {
  it('keeps borders inside the square', () => {
    expect(clampRectToMax({ x: 5900, y: -10, width: 400, height: 200 })).toEqual({ x: 5600, y: 0 });
    expect(clampRectToMax({ x: 100, y: 100, width: 400, height: 200 })).toEqual({ x: 100, y: 100 });
  });
  it('pins an oversized rect to the origin', () => {
    expect(clampRectToMax({ x: 50, y: 50, width: 7000, height: 7000 })).toEqual({ x: 0, y: 0 });
  });
});

describe('arrowPolygonPoints', () => {
  const head = { pointerLength: 12, pointerWidth: 12 };
  const bounds = (pts: { x: number; y: number }[]) => ({
    minX: Math.min(...pts.map((p) => p.x)), maxX: Math.max(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)), maxY: Math.max(...pts.map((p) => p.y)),
  });
  it('widens a vertical arrow in X by pointerWidth/2 (Konva getSelfRect does not)', () => {
    const b = bounds(arrowPolygonPoints([200, 200, 200, 400], head));
    expect(b.minX).toBe(194); expect(b.maxX).toBe(206);
    expect(b.minY).toBe(200); expect(b.maxY).toBe(400);
  });
  it('widens a horizontal arrow in Y by pointerWidth/2', () => {
    const b = bounds(arrowPolygonPoints([100, 100, 300, 100], head));
    expect(b.minY).toBe(94); expect(b.maxY).toBe(106);
    expect(b.minX).toBe(100); expect(b.maxX).toBe(300);
  });
  it('keeps a diagonal head inside the shaft bbox', () => {
    const b = bounds(arrowPolygonPoints([100, 100, 200, 200], head));
    expect(b.minX).toBe(100); expect(b.maxX).toBe(200);
    expect(b.minY).toBe(100); expect(b.maxY).toBe(200);
  });
  it('adds a head at the beginning when pointerAtBeginning', () => {
    const b = bounds(arrowPolygonPoints([200, 400, 200, 200], { ...head, pointerAtBeginning: true }));
    expect(b.minX).toBe(194); expect(b.maxX).toBe(206);
  });
  it('returns just the shaft points for a degenerate arrow', () => {
    expect(arrowPolygonPoints([50, 50, 50, 50], head)).toEqual([{ x: 50, y: 50 }, { x: 50, y: 50 }]);
    expect(arrowPolygonPoints([50, 50], head)).toEqual([{ x: 50, y: 50 }]);
  });
});

describe('unionBounds', () => {
  it('returns null for no rects', () => {
    expect(unionBounds([])).toBeNull();
  });
  it('computes the bounding box, including negative origins', () => {
    expect(
      unionBounds([
        { x: 10, y: 10, width: 20, height: 20 },
        { x: -5, y: 30, width: 10, height: 10 },
      ]),
    ).toEqual({ x: -5, y: 10, width: 35, height: 30 });
  });
});
