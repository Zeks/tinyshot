import path from 'node:path';

const pad = (n: number): string => String(n).padStart(2, '0');

/** YYYYMMDD in local time. */
export function formatDateFolder(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/** hhmmss, 24-hour local time. */
export function formatTimeStamp(date: Date): string {
  return `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function screenshotFileName(date: Date, unique?: string): string {
  return `${formatDateFolder(date)}_${formatTimeStamp(date)}${unique ? `_${unique}` : ''}.png`;
}

/** screenshots/YYYYMMDD/YYYYMMDD_hhmmss[_unique].png under the target folder. */
export function buildScreenshotPath(targetFolder: string, date: Date, unique?: string): string {
  return path.join(targetFolder, 'screenshots', formatDateFolder(date), screenshotFileName(date, unique));
}

/** uploads/YYYYMMDD/upload_YYYYMMDD_hhmmss[_unique].png — pasted-in images from
 *  apps with no TinyShot meta, converted to a PNG carrying our chunk. The
 *  `upload_` prefix keeps upload stems distinct from screenshot stems. */
export function uploadFileName(date: Date, unique?: string): string {
  return `upload_${screenshotFileName(date, unique)}`;
}
export function buildUploadPath(targetFolder: string, date: Date, unique?: string): string {
  return path.join(targetFolder, 'uploads', formatDateFolder(date), uploadFileName(date, unique));
}

/** scrap/uploads/YYYYMMDD/<stem>.png — the scrapheap mirror of uploads/. */
export function uploadScrapPathFor(file: string): string {
  const parts = file.split(/[\\/]+/);
  const idx = parts.lastIndexOf('uploads');
  const stem = parts[parts.length - 1].replace(/\.png$/i, '');
  if (idx < 0) return path.join(parts.slice(0, -1).join(path.sep), 'scrap', 'uploads', `${stem}.png`);
  return parts[idx + 1] && /^\d{8}$/.test(parts[idx + 1])
    ? path.join(parts.slice(0, idx).join(path.sep), 'scrap', 'uploads', parts[idx + 1], `${stem}.png`)
    : path.join(parts.slice(0, idx).join(path.sep), 'scrap', 'uploads', `${stem}.png`);
}

/**
 * Where a `{stem, dateFolder}` reference may live, in preference order:
 * the live screenshot, then the scrapheap (dedup renames `<stem>-N.png`),
 * then the legacy flat layout. First existing candidate wins.
 */
export function refCandidates(targetFolder: string, stem: string, dateFolder: string): string[] {
  const out: string[] = [];
  // Screenshots first, then uploads (external pastes), each live then scrap.
  for (const sub of ['screenshots', 'uploads'] as const) {
    out.push(dateFolder
      ? path.join(targetFolder, sub, dateFolder, `${stem}.png`)
      : path.join(targetFolder, sub, `${stem}.png`));
    out.push(dateFolder
      ? path.join(targetFolder, 'scrap', sub, dateFolder, `${stem}.png`)
      : path.join(targetFolder, 'scrap', sub, `${stem}.png`));
  }
  // Legacy flat layout: the file sits directly in the target folder (or its
  // scrapheap mirror), with no screenshots/ or uploads/ segment at all.
  out.push(path.join(targetFolder, `${stem}.png`));
  out.push(path.join(targetFolder, 'scrap', `${stem}.png`));
  return out;
}

/** Split a screenshot/upload path into its target folder + date folder + stem. */
function parseScreenshotPath(file: string): { targetFolder: string; dateFolder: string; stem: string; segmented: boolean } {
  const parts = file.split(/[\\/]+/);
  const idx = Math.max(parts.lastIndexOf('screenshots'), parts.lastIndexOf('uploads'));
  const name = parts[parts.length - 1];
  const stem = name.replace(/\.png$/i, '');
  // Legacy flat files sit directly in the target folder (e.g. Windows'
  // `Screenshot 2025-06-20 004121.png`): the containing dir IS the target.
  if (idx < 0) return { targetFolder: path.dirname(file), dateFolder: '', stem, segmented: false };
  // Only a YYYYMMDD segment is a date folder; a flat `screenshots/<stem>.png`
  // has the filename next instead.
  const next = parts[idx + 1] ?? '';
  return { targetFolder: parts.slice(0, idx).join(path.sep), dateFolder: /^\d{8}$/.test(next) ? next : '', stem, segmented: true };
}

/** canvases/YYYYMMDD/<stem>_canvas.png — the edited copy; the original is never altered. */
export function canvasPathFor(file: string): string {
  const { targetFolder, dateFolder, stem } = parseScreenshotPath(file);
  return dateFolder
    ? path.join(targetFolder, 'canvases', dateFolder, `${stem}_canvas.png`)
    : path.join(targetFolder, 'canvases', `${stem}_canvas.png`);
}

/** canvases/YYYYMMDD/<stem>_canvas.json — durable serialized scene beside the flattened PNG. */
export function scenePathFor(file: string): string {
  const { targetFolder, dateFolder, stem } = parseScreenshotPath(file);
  return dateFolder
    ? path.join(targetFolder, 'canvases', dateFolder, `${stem}_canvas.json`)
    : path.join(targetFolder, 'canvases', `${stem}_canvas.json`);
}

/** Preserved breaking-change canvas: <stem>_canvas.<writtenVersion>.json / .png beside the live canvas. */
export function preservedScenePathFor(file: string, version: string): string {
  return scenePathFor(file).replace(/\.json$/i, `.${version}.json`);
}
export function preservedCanvasPathFor(file: string, version: string): string {
  return canvasPathFor(file).replace(/\.png$/i, `.${version}.png`);
}

/**
 * flattened/<same relative path as the source> — a pixel-only backup copy
 * of the current canvas (Q75): `screenshots/YYYYMMDD/<stem>.png` mirrors to
 * `flattened/screenshots/YYYYMMDD/<stem>.png` (same subfolders, same file
 * name, no `_canvas` suffix). A manual backup for valuable work, not a
 * second live store: nothing reads from here.
 */
export function flattenedPathFor(file: string): string {
  const { targetFolder, stem } = parseScreenshotPath(file);
  const rel = path.relative(targetFolder, file);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel)
    ? path.join(targetFolder, 'flattened', rel)
    : path.join(targetFolder, 'flattened', `${stem}.png`);
}

/** temp/<stem>_canvas.json — a stashed (reverted) canvas, valid until relaunch. */
export function tempPathFor(file: string): string {
  const { targetFolder, stem } = parseScreenshotPath(file);
  return path.join(targetFolder, 'temp', `${stem}_canvas.json`);
}

/** True when the path lives under a `scrap/` segment (already in the scrapheap). */
export function isScrapPath(file: string): boolean {
  return file.split(/[\\/]+/).includes('scrap');
}

/** The live (pre-scrap) equivalent of a scrapheap path: drop the `scrap` segment. */
export function unscrapPath(file: string): string {
  const parts = file.split(/[\\/]+/);
  const idx = parts.indexOf('scrap');
  if (idx < 0) return file;
  parts.splice(idx, 1);
  return parts.join(path.sep);
}

export function tempRoot(targetFolder: string): string {
  return path.join(targetFolder, 'temp');
}

/** scrap/screenshots|canvases/YYYYMMDD/<name> — deleted screenshot + its canvas. */
export function scrapPathFor(file: string, kind: 'screenshot' | 'canvas' | 'scene'): string {
  const { targetFolder, dateFolder, stem, segmented } = parseScreenshotPath(file);
  const name = kind === 'scene' ? `${stem}_canvas.json` : kind === 'canvas' ? `${stem}_canvas.png` : `${stem}.png`;
  if (kind === 'screenshot' && !segmented) return path.join(targetFolder, 'scrap', name);
  const sub = kind === 'screenshot' ? 'screenshots' : 'canvases';
  return dateFolder
    ? path.join(targetFolder, 'scrap', sub, dateFolder, name)
    : path.join(targetFolder, 'scrap', sub, name);
}
