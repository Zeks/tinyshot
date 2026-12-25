import { CANVAS_FORMAT, parseCanvasEnvelope } from '../shared/canvasFormat.js';
import type { Kind, Serialized } from './types.js';

const KNOWN_KINDS: ReadonlySet<string> = new Set(['base', 'paste', 'rect', 'ellipse', 'arrow', 'text', 'blur', 'erase']);

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const positive = (v: unknown, fallback: number): number | undefined => {
  const n = num(v, NaN);
  return Number.isFinite(n) && n > 0 ? n : fallback > 0 ? fallback : undefined;
};

/**
 * Approximate one raw item into a Serialized, or drop it if unusable.
 * Unknown kinds/fields are ignored; missing/invalid fields take defaults
 * (rebuild() already tolerates these, so minor/patch drift stays editable).
 */
export function sanitizeItem(raw: unknown): Serialized | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.kind !== 'string' || !KNOWN_KINDS.has(s.kind)) return null;
  const kind = s.kind as Kind;
  const width = num(s.width, 0);
  const height = num(s.height, 0);
  if (width < 1 || width > 100000 || height < 1 || height > 100000) return null;
  const item: Serialized = {
    kind,
    x: num(s.x, 0), y: num(s.y, 0), width, height,
    scaleX: num(s.scaleX, 1) || 1, scaleY: num(s.scaleY, 1) || 1,
  };
  if (typeof s.opacity === 'number' && Number.isFinite(s.opacity)) item.opacity = Math.min(1, Math.max(0, s.opacity));
  if (kind === 'base' || kind === 'paste') {
    if (typeof s.src === 'string' && /^data:image\/png;base64,/.test(s.src)) item.src = s.src;
    if (s.ref && typeof s.ref === 'object') {
      const ref = s.ref as Record<string, unknown>;
      if (/^[\w\-() ]+$/.test(String(ref.stem ?? '')) && (ref.dateFolder === '' || /^\d{8}$/.test(String(ref.dateFolder ?? '')))) {
        item.ref = { stem: String(ref.stem), dateFolder: String(ref.dateFolder ?? '') };
      }
    }
    if (!item.src && !item.ref) return null; // an image with no pixels and no ref is nothing
  }
  if (kind === 'text') {
    item.text = typeof s.text === 'string' ? s.text : '';
    item.fontSize = positive(s.fontSize, 24) ?? 24;
    item.fill = str(s.fill) ?? '#000';
  }
  if (typeof s.stroke === 'string') item.stroke = s.stroke;
  if (typeof s.fill === 'string' && item.fill === undefined) item.fill = s.fill;
  const sw = positive(s.strokeWidth, 0);
  if (sw !== undefined) item.strokeWidth = sw;
  if (kind === 'arrow') {
    item.points = Array.isArray(s.points) && s.points.length >= 2 && s.points.every((p) => typeof p === 'number' && Number.isFinite(p))
      ? (s.points as number[])
      : [0, 0, 10, 10];
  }
  if (kind === 'blur') item.blurRadius = positive(s.blurRadius, 8) ?? 8;
  return item;
}

export interface ParsedCanvas {
  status: 'ok' | 'breaking' | 'corrupt';
  writtenVersion: string | null;
  items: Serialized[];
  /** Stage size in stage coords, if the scene carried one (legacy: absent). */
  stageWidth?: number;
  stageHeight?: number;
}

/** Parse + sanitize a scene/stash/clipboard payload against the running app version. */
export function parseCanvas(json: string, currentVersion: string): ParsedCanvas {
  const env = parseCanvasEnvelope(json, currentVersion);
  const items: Serialized[] = [];
  for (const raw of env.items) {
    const item = sanitizeItem(raw);
    if (item) items.push(item);
  }
  return { status: env.status, writtenVersion: env.writtenVersion, items, stageWidth: env.stage?.width, stageHeight: env.stage?.height };
}

/** Write the current envelope. `extra` (e.g. clipboard uuid) rides alongside items. */
export function encodeCanvas(items: Serialized[], appVersion: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ format: CANVAS_FORMAT, appVersion, savedAt: new Date().toISOString(), ...extra, items });
}
