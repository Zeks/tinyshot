import zlib from 'node:zlib';

/** Max decompressed payload size on extract: a zTXt/iTXt zip bomb guard. */
export const MAX_PAYLOAD_BYTES = 10_000_000;

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** CRC32 (PNG chunk checksum) over type + data. */
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Parse PNG chunks; returns null for non-PNG / truncated input. */
function parseChunks(png: Buffer): { type: string; data: Buffer }[] | null {
  if (png.length < 8 || !png.subarray(0, 8).equals(SIGNATURE)) return null;
  const chunks: { type: string; data: Buffer }[] = [];
  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    if (offset + 12 + length > png.length) return null;
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    chunks.push({ type, data: png.subarray(offset + 8, offset + 8 + length) });
    offset += 12 + length;
    if (type === 'IEND') return chunks;
  }
  return null;
}

/**
 * Insert an iTXt chunk (UTF-8, compressed) carrying `text`, replacing any
 * existing chunk with the same keyword. iTXt (not zTXt) so Cyrillic text
 * nodes survive: zTXt text is Latin-1 only.
 */
export function injectChunk(png: Buffer<ArrayBuffer>, keyword: string, text: string): Buffer<ArrayBuffer> {
  const chunks = parseChunks(png);
  if (!chunks) return png;
  const keywordBytes = Buffer.from(keyword, 'latin1');
  const data = Buffer.concat([
    keywordBytes,
    Buffer.from([0]), // null separator
    Buffer.from([1, 0]), // compression flag = compressed, method = zlib
    Buffer.from([0]), // empty language tag
    Buffer.from([0]), // empty translated keyword
    zlib.deflateSync(Buffer.from(text, 'utf8'), { level: 9 }),
  ]);
  const kept = chunks.filter((c) => {
    if (c.type !== 'iTXt' && c.type !== 'zTXt' && c.type !== 'tEXt') return true;
    const nul = c.data.indexOf(0);
    return c.data.subarray(0, nul).toString('latin1') !== keyword;
  });
  const iend = kept.findIndex((c) => c.type === 'IEND');
  const parts = [SIGNATURE, ...kept.slice(0, iend).map((c) => chunk(c.type, c.data)), chunk('iTXt', data), chunk('IEND', Buffer.alloc(0))];
  return Buffer.concat(parts) as Buffer<ArrayBuffer>;
}

/** Pixel size from the IHDR chunk, or null for non-PNG / truncated input. */
export function pngDimensions(png: Buffer): { width: number; height: number } | null {
  if (png.length < 24 || !png.subarray(0, 8).equals(SIGNATURE)) return null;
  if (png.readUInt32BE(8) !== 13 || png.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Extract the chunk for `keyword` (iTXt/zTXt/tEXt), or null if absent/corrupt. */
export function extractChunk(png: Buffer, keyword: string): string | null {
  const chunks = parseChunks(png);
  if (!chunks) return null;
  for (const c of chunks) {
    if (c.type !== 'iTXt' && c.type !== 'zTXt' && c.type !== 'tEXt') continue;
    const nul = c.data.indexOf(0);
    if (nul < 0 || c.data.subarray(0, nul).toString('latin1') !== keyword) continue;
    try {
      if (c.type === 'tEXt') return c.data.subarray(nul + 1).toString('latin1');
      if (c.type === 'zTXt') {
        if (c.data[nul + 1] !== 0) return null; // compression method must be zlib
        return zlib.inflateSync(c.data.subarray(nul + 2), { maxOutputLength: MAX_PAYLOAD_BYTES }).toString('utf8');
      }
      // iTXt: keyword, 0, compressionFlag, compressionMethod, 0 (lang), 0 (translated), text
      const flag = c.data[nul + 1];
      const method = c.data[nul + 2];
      if (method !== 0) return null;
      let rest = c.data.subarray(nul + 3);
      const langEnd = rest.indexOf(0);
      if (langEnd < 0) return null;
      rest = rest.subarray(langEnd + 1);
      const transEnd = rest.indexOf(0);
      if (transEnd < 0) return null;
      const text = rest.subarray(transEnd + 1);
      return (flag === 1 ? zlib.inflateSync(text, { maxOutputLength: MAX_PAYLOAD_BYTES }) : text).toString('utf8');
    } catch {
      return null;
    }
  }
  return null;
}
