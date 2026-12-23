import { describe, expect, it } from 'vitest';
import { normalizeRect, textFontSize, unionBounds, unzoomPoint, zoomPoint } from '../src/shared/geometry';

describe('normalizeRect', () => {
  it('normalizes a down-right drag', () => {
    expect(normalizeRect(10, 20, 110, 70)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  });
  it('normalizes an up-left drag', () => {
    expect(normalizeRect(110, 70, 10, 20)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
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
