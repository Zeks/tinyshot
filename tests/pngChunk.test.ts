import { describe, expect, it } from 'vitest';
import zlib from 'node:zlib';
import { extractChunk, injectChunk, pngDimensions } from '../src/main/pngChunk';

// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

describe('pngChunk', () => {
  it('round-trips a payload through an iTXt chunk', () => {
    const payload = JSON.stringify({ v: 1, uuid: 'abc', items: [{ kind: 'text', text: 'Привет, мир!' }] });
    expect(extractChunk(injectChunk(PNG, 'TinyShot', payload), 'TinyShot')).toBe(payload);
  });

  it('preserves the PNG signature and other chunks', () => {
    const out = injectChunk(PNG, 'TinyShot', 'x');
    expect(out.subarray(0, 8).equals(PNG.subarray(0, 8))).toBe(true);
    expect(out.length).toBeGreaterThan(PNG.length);
  });

  it('replaces, not appends, on a second inject with the same keyword', () => {
    const out = injectChunk(injectChunk(PNG, 'TinyShot', 'first'), 'TinyShot', 'second');
    expect(extractChunk(out, 'TinyShot')).toBe('second');
  });

  it('returns null for a plain PNG, a wrong keyword, and non-PNG input', () => {
    expect(extractChunk(PNG, 'TinyShot')).toBeNull();
    expect(extractChunk(injectChunk(PNG, 'Other', 'x'), 'TinyShot')).toBeNull();
    expect(extractChunk(Buffer.from('not a png'), 'TinyShot')).toBeNull();
    expect(injectChunk(Buffer.from('not a png'), 'TinyShot', 'x').toString()).toBe('not a png');
  });

  it('reads legacy tEXt and zTXt chunks', () => {
    const textChunk = (type: string, data: Buffer): Buffer => {
      const out = Buffer.alloc(12 + data.length);
      out.writeUInt32BE(data.length, 0);
      out.write(type, 4, 'ascii');
      data.copy(out, 8);
      return out; // CRC intentionally left 0: parseChunks does not verify it
    };
    const withText = Buffer.concat([
      PNG.subarray(0, 8),
      textChunk('tEXt', Buffer.concat([Buffer.from('TinyShot'), Buffer.from([0]), Buffer.from('plain', 'latin1')])),
      PNG.subarray(PNG.length - 12),
    ]);
    expect(extractChunk(withText, 'TinyShot')).toBe('plain');
    const withZ = Buffer.concat([
      PNG.subarray(0, 8),
      textChunk('zTXt', Buffer.concat([Buffer.from('TinyShot'), Buffer.from([0, 0]), zlib.deflateSync(Buffer.from('Привет'))])),
      PNG.subarray(PNG.length - 12),
    ]);
    expect(extractChunk(withZ, 'TinyShot')).toBe('Привет');
  });

  it('reads pixel dimensions from the IHDR chunk', () => {
    expect(pngDimensions(PNG)).toEqual({ width: 1, height: 1 });
    expect(pngDimensions(Buffer.from('not a png'))).toBeNull();
    expect(pngDimensions(PNG.subarray(0, 10))).toBeNull();
  });

  it('guards against a decompression bomb', () => {
    const bomb = injectChunk(PNG, 'TinyShot', 'x'.repeat(20_000_000));
    expect(extractChunk(bomb, 'TinyShot')).toBeNull();
  });
});
