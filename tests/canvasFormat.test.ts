import { describe, expect, it } from 'vitest';
import { isBreakingVersion, parseCanvasEnvelope, parseSemVer } from '../src/shared/canvasFormat';
import { encodeCanvas, parseCanvas, sanitizeItem } from '../src/renderer/editor/canvasFormat';

describe('parseSemVer', () => {
  it('parses strict Major.Minor.Patch', () => {
    expect(parseSemVer('1.2.3')).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(parseSemVer('0.1.0')).toEqual({ major: 0, minor: 1, patch: 0 });
  });
  it('rejects non-semver', () => {
    for (const v of ['1.0', 'v1.2.3', '1.2.3-beta', '1.2.x', '', 123, null, undefined]) {
      expect(parseSemVer(v)).toBeNull();
    }
  });
});

describe('isBreakingVersion', () => {
  it('only a Major difference is breaking', () => {
    expect(isBreakingVersion('2.0.0', '1.9.9')).toBe(true);
    expect(isBreakingVersion('1.0.0', '2.0.0')).toBe(true);
    expect(isBreakingVersion('1.2.0', '1.1.9')).toBe(false);
    expect(isBreakingVersion('1.2.3', '1.2.4')).toBe(false);
    expect(isBreakingVersion('1.2.3', '1.2.3')).toBe(false);
    expect(isBreakingVersion(null, '1.0.0')).toBe(false); // legacy unversioned
    expect(isBreakingVersion('garbage', '1.0.0')).toBe(false);
  });
});

describe('parseCanvasEnvelope', () => {
  it('loads legacy bare-array and {v:1} envelopes', () => {
    expect(parseCanvasEnvelope('[{"kind":"rect"}]', '1.0.0')).toMatchObject({ status: 'ok', writtenVersion: null, format: 1 });
    expect(parseCanvasEnvelope('{"v":1,"items":[]}', '1.0.0')).toMatchObject({ status: 'ok', format: 1 });
  });
  it('flags a different Major as breaking, keeps its version', () => {
    expect(parseCanvasEnvelope('{"format":2,"appVersion":"2.0.0","items":[]}', '1.4.0')).toMatchObject({ status: 'breaking', writtenVersion: '2.0.0', format: 2 });
    expect(parseCanvasEnvelope('{"format":2,"appVersion":"0.9.0","items":[]}', '1.0.0')).toMatchObject({ status: 'breaking', writtenVersion: '0.9.0' });
  });
  it('accepts Minor/Patch drift both ways', () => {
    expect(parseCanvasEnvelope('{"format":2,"appVersion":"1.9.0","items":[]}', '1.0.0').status).toBe('ok');
    expect(parseCanvasEnvelope('{"format":2,"appVersion":"1.0.0","items":[]}', '1.9.0').status).toBe('ok');
  });
  it('is corrupt on bad JSON or missing items', () => {
    expect(parseCanvasEnvelope('{oops', '1.0.0').status).toBe('corrupt');
    expect(parseCanvasEnvelope('{"format":2}', '1.0.0').status).toBe('corrupt');
    expect(parseCanvasEnvelope('42', '1.0.0').status).toBe('corrupt');
  });
});

describe('sanitizeItem', () => {
  it('keeps a well-formed item, drops unknown kinds', () => {
    expect(sanitizeItem({ kind: 'rect', x: 1, y: 2, width: 10, height: 5, scaleX: 1, scaleY: 1 })).toMatchObject({ kind: 'rect', x: 1, width: 10 });
    expect(sanitizeItem({ kind: 'freehand', x: 0, y: 0, width: 10, height: 5 })).toBeNull();
    expect(sanitizeItem(null)).toBeNull();
  });
  it('defaults missing/invalid fields (approximation)', () => {
    const t = sanitizeItem({ kind: 'text', width: 50, height: 20, text: 42 });
    expect(t).toMatchObject({ kind: 'text', x: 0, y: 0, scaleX: 1, scaleY: 1, text: '', fontSize: 24, fill: '#000' });
    const a = sanitizeItem({ kind: 'arrow', width: 10, height: 10, points: 'nope' });
    expect(a?.points).toEqual([0, 0, 10, 10]);
  });
  it('drops image items with neither src nor valid ref', () => {
    expect(sanitizeItem({ kind: 'paste', width: 10, height: 10 })).toBeNull();
    expect(sanitizeItem({ kind: 'paste', width: 10, height: 10, ref: { stem: 'a', dateFolder: '' } })?.ref).toEqual({ stem: 'a', dateFolder: '' });
  });
});

describe('encodeCanvas / parseCanvas round-trip', () => {
  const items = [{ kind: 'rect' as const, x: 10, y: 10, width: 40, height: 30, scaleX: 1, scaleY: 1, stroke: '#f00', strokeWidth: 4 }];
  it('writes format 2 + appVersion and reads back', () => {
    const json = encodeCanvas(items, '1.2.3');
    expect(JSON.parse(json)).toMatchObject({ format: 2, appVersion: '1.2.3' });
    expect(parseCanvas(json, '1.2.3')).toMatchObject({ status: 'ok', writtenVersion: '1.2.3', items });
  });
  it('round-trips the stage size, and tolerates its absence (legacy)', () => {
    const parsed = parseCanvas(encodeCanvas(items, '1.0.0', { stage: { width: 2532.89, height: 1500 } }), '1.0.0');
    expect({ stageWidth: parsed.stageWidth, stageHeight: parsed.stageHeight }).toEqual({ stageWidth: 2532.89, stageHeight: 1500 });
    expect(parseCanvas(encodeCanvas(items, '1.0.0'), '1.0.0').stageWidth).toBeUndefined();
    expect(parseCanvas('{"format":2,"appVersion":"1.0.0","stage":{"width":-5,"height":1500},"items":[]}', '1.0.0').stageWidth).toBeUndefined();
  });
  it('carries extra fields (clipboard uuid) without breaking parsing', () => {
    const parsed = parseCanvas(encodeCanvas(items, '1.0.0', { uuid: 'abc' }), '1.0.0');
    expect(parsed.status).toBe('ok');
    expect(parsed.items).toHaveLength(1);
  });
});
