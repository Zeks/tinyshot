/** Canvas (internal scene) format versioning. Pure: shared by main + renderer. */

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

/** Current envelope shape. 1 = legacy `{v:1, items}` / bare array. 2 = `{format:2, appVersion, items}`. */
export const CANVAS_FORMAT = 2;

/** Strict `Major.Minor.Patch`; anything else (incl. `1.0`, `v1.2.3`, prerelease) is unparsable. */
export function parseSemVer(value: unknown): SemVer | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

/**
 * A canvas is truly breaking iff it was written by a different Major than the
 * running app (semver: Major = breaking). Minor/Patch differences in either
 * direction, and unversioned/legacy files, are approximated instead.
 */
export function isBreakingVersion(written: unknown, current: unknown): boolean {
  const w = parseSemVer(written);
  const c = parseSemVer(current);
  return !!w && !!c && w.major !== c.major;
}

export type CanvasEnvelopeStatus = 'ok' | 'breaking' | 'corrupt';

export interface ParsedCanvasEnvelope {
  status: CanvasEnvelopeStatus;
  /** Version the file was written with, if a valid semver was present. */
  writtenVersion: string | null;
  /** Envelope format number (1 for legacy, CANVAS_FORMAT for current). */
  format: number;
  /** Raw items; sanitizing into Serialized[] is the renderer's job. */
  items: unknown[];
  /** Stage size in stage coords when written, if present and sane. */
  stage?: { width: number; height: number };
}

function sanitizeStage(v: unknown): { width: number; height: number } | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const s = v as Record<string, unknown>;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 100000;
  return ok(s.width) && ok(s.height) ? { width: s.width, height: s.height } : undefined;
}

/** Parse a durable scene / stash / clipboard payload. Never throws. */
export function parseCanvasEnvelope(json: string, currentVersion: unknown): ParsedCanvasEnvelope {
  const corrupt: ParsedCanvasEnvelope = { status: 'corrupt', writtenVersion: null, format: 0, items: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return corrupt;
  }
  // Legacy: bare item array (pre-envelope stash / earliest scenes).
  if (Array.isArray(parsed)) return { status: 'ok', writtenVersion: null, format: 1, items: parsed };
  if (!parsed || typeof parsed !== 'object') return corrupt;
  const obj = parsed as Record<string, unknown>;
  const items = obj.items;
  if (!Array.isArray(items)) return corrupt;
  const writtenVersion = parseSemVer(obj.appVersion) ? (obj.appVersion as string).trim() : null;
  const format = typeof obj.format === 'number' ? obj.format : typeof obj.v === 'number' ? obj.v : 1;
  const stage = sanitizeStage(obj.stage);
  if (isBreakingVersion(writtenVersion, currentVersion)) {
    return { status: 'breaking', writtenVersion, format, items, stage };
  }
  return { status: 'ok', writtenVersion, format, items, stage };
}
