import { BrowserWindow, desktopCapturer, nativeImage, screen } from 'electron';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { Rect } from '../shared/geometry';
import { buildScreenshotPath } from '../shared/naming';
import { writeAtomic, type AppState, type DisplaySnapshot } from './state';

export async function displaySource(display: Electron.Display) {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) },
  });
  return sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
}

/** Freeze every display at hotkey time (clean, no cursor); accept crops from these. */
export async function captureDisplays(state: AppState): Promise<void> {
  const cursor = screen.getCursorScreenPoint();
  state.snapshots.clear();
  for (const display of screen.getAllDisplays()) {
    const source = await displaySource(display);
    if (source) state.snapshots.set(display.id, { png: source.thumbnail.toPNG(), cursor });
  }
}

export function clearSnapshots(state: AppState): void {
  state.snapshots.clear();
}

/** Standard arrow cursor, drawn at device px (x, y) with hotspot at (0, 0). Traced from aero_arrow.cur: 12x19 glyph in a 32px bitmap. */
export function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 32;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 12 * s, y + 12 * s);
  ctx.lineTo(x + 12 * s, y + 13 * s);
  ctx.lineTo(x + 4 * s, y + 14 * s);
  ctx.lineTo(x + 5 * s, y + 16 * s);
  ctx.lineTo(x + 8 * s, y + 19 * s);
  ctx.lineTo(x + 10 * s, y + 18 * s);
  ctx.lineTo(x + 7 * s, y + 13 * s);
  ctx.lineTo(x, y + 13 * s);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = Math.max(1, s);
  ctx.stroke();
}

/** Composite the frozen cursor onto a cropped PNG at its frozen position. */
async function withCursor(png: Buffer, cursor: { x: number; y: number }, rect: Rect, scale: number): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width: 1, height: 1, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  // encodeURIComponent: the `#` in '#fff'/'#000' would truncate the data URL.
  await win.loadURL('data:text/html,' + encodeURIComponent(`<canvas id="c"></canvas><script>
    window.paint=async(png,cx,cy,size)=>{
      const c=document.getElementById('c'),x=c.getContext('2d');
      const i=new Image(); await new Promise(r=>{i.onload=r;i.src='data:image/png;base64,'+png;});
      c.width=i.naturalWidth; c.height=i.naturalHeight; x.drawImage(i,0,0);
      const s=size/32; x.beginPath();
      x.moveTo(cx,cy); x.lineTo(cx+12*s,cy+12*s); x.lineTo(cx+12*s,cy+13*s); x.lineTo(cx+4*s,cy+14*s);
      x.lineTo(cx+5*s,cy+16*s); x.lineTo(cx+8*s,cy+19*s); x.lineTo(cx+10*s,cy+18*s); x.lineTo(cx+7*s,cy+13*s); x.lineTo(cx,cy+13*s); x.closePath();
      x.fillStyle='#fff'; x.fill(); x.strokeStyle='#000'; x.lineWidth=Math.max(1,s); x.stroke();
      return c.toDataURL();};</script>`));
  const dataUrl = await win.webContents.executeJavaScript(
    `window.paint(${JSON.stringify(png.toString('base64'))}, ${JSON.stringify((cursor.x - rect.x) * scale)}, ${JSON.stringify((cursor.y - rect.y) * scale)}, ${JSON.stringify(32 * scale)})`,
  );
  win.destroy();
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

/** Composite per-display patches into one PNG via a hidden canvas window. */
export async function stitchPatches(patches: { dataUrl: string; dx: number; dy: number; dw: number; dh: number }[], width: number, height: number): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width: 1, height: 1, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  await win.loadURL('data:text/html,' + encodeURIComponent(`<canvas id="c" width="${width}" height="${height}"></canvas><script>window.stitch=async(p)=>{const c=document.getElementById('c'),x=c.getContext('2d');for(const q of p){const i=new Image();await new Promise(r=>{i.onload=r;i.src=q.dataUrl;});x.drawImage(i,q.dx,q.dy,q.dw,q.dh);}return c.toDataURL();};</script>`));
  const dataUrl = await win.webContents.executeJavaScript(`window.stitch(${JSON.stringify(patches)})`);
  win.destroy();
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

function snapshotFor(state: AppState, display: Electron.Display): DisplaySnapshot | null {
  return state.snapshots.get(display.id) ?? null;
}

async function cropFromSnapshot(snap: DisplaySnapshot, display: Electron.Display, rect: Rect): Promise<Buffer> {
  const img = nativeImage.createFromBuffer(snap.png);
  return img.crop({
    x: Math.round((rect.x - display.bounds.x) * display.scaleFactor),
    y: Math.round((rect.y - display.bounds.y) * display.scaleFactor),
    width: Math.round(rect.width * display.scaleFactor),
    height: Math.round(rect.height * display.scaleFactor),
  }).toPNG();
}

export async function captureAndSave(state: AppState, rect: Rect, withCursorFlag: boolean): Promise<{ file: string; displayId: number }> {
  const displays = screen.getAllDisplays();
  const hits = displays.filter((d) => rect.x < d.bounds.x + d.bounds.width && rect.x + rect.width > d.bounds.x && rect.y < d.bounds.y + d.bounds.height && rect.y + rect.height > d.bounds.y);
  const displayId = (displays.find((d) => rect.x + rect.width / 2 >= d.bounds.x && rect.x + rect.width / 2 < d.bounds.x + d.bounds.width && rect.y + rect.height / 2 >= d.bounds.y && rect.y + rect.height / 2 < d.bounds.y + d.bounds.height) ?? screen.getPrimaryDisplay()).id;
  let png: Buffer;
  let cursor: { x: number; y: number } | null = null;
  if (hits.length <= 1) {
    const display = hits[0] ?? screen.getPrimaryDisplay();
    const snap = snapshotFor(state, display);
    if (snap) {
      png = await cropFromSnapshot(snap, display, rect);
      cursor = snap.cursor;
    } else {
      const source = await displaySource(display);
      if (!source) throw new Error('no screen source');
      png = source.thumbnail.crop({
        x: Math.round((rect.x - display.bounds.x) * display.scaleFactor),
        y: Math.round((rect.y - display.bounds.y) * display.scaleFactor),
        width: Math.round(rect.width * display.scaleFactor),
        height: Math.round(rect.height * display.scaleFactor),
      }).toPNG();
    }
    if (withCursorFlag && cursor) png = await withCursor(png, cursor, rect, display.scaleFactor);
  } else {
    const scale = Math.max(...hits.map((d) => d.scaleFactor));
    const patches: { dataUrl: string; dx: number; dy: number; dw: number; dh: number }[] = [];
    for (const d of hits) {
      const ix = Math.max(rect.x, d.bounds.x);
      const iy = Math.max(rect.y, d.bounds.y);
      const iw = Math.min(rect.x + rect.width, d.bounds.x + d.bounds.width) - ix;
      const ih = Math.min(rect.y + rect.height, d.bounds.y + d.bounds.height) - iy;
      if (iw <= 0 || ih <= 0) continue;
      const snap = snapshotFor(state, d);
      const patch = snap
        ? nativeImage.createFromBuffer(snap.png).crop({
            x: Math.round((ix - d.bounds.x) * d.scaleFactor),
            y: Math.round((iy - d.bounds.y) * d.scaleFactor),
            width: Math.round(iw * d.scaleFactor),
            height: Math.round(ih * d.scaleFactor),
          })
        : (await displaySource(d))?.thumbnail.crop({
            x: Math.round((ix - d.bounds.x) * d.scaleFactor),
            y: Math.round((iy - d.bounds.y) * d.scaleFactor),
            width: Math.round(iw * d.scaleFactor),
            height: Math.round(ih * d.scaleFactor),
          });
      if (!patch) continue;
      if (snap) cursor = snap.cursor;
      patches.push({ dataUrl: patch.toDataURL(), dx: Math.round((ix - rect.x) * scale), dy: Math.round((iy - rect.y) * scale), dw: Math.round(iw * scale), dh: Math.round(ih * scale) });
    }
    png = await stitchPatches(patches, Math.round(rect.width * scale), Math.round(rect.height * scale));
    if (withCursorFlag && cursor) png = await withCursor(png, cursor, rect, scale);
  }
  // Millisecond + random suffix, re-rolled while the name exists, so two
  // captures in the same second never overwrite each other.
  let file = '';
  do {
    const now = new Date();
    file = buildScreenshotPath(state.settings.targetFolder, now, `${String(now.getMilliseconds()).padStart(3, '0')}-${randomBytes(3).toString('hex')}`);
  } while (fs.existsSync(file));
  writeAtomic(file, png);
  return { file, displayId };
}

export function listRecent(state: AppState, limit: number): string[] {
  const root = path.join(state.settings.targetFolder, 'screenshots');
  const files: { file: string; mtime: number }[] = [];
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.png')) {
        try {
          files.push({ file: full, mtime: fs.statSync(full).mtimeMs });
        } catch {
          /* ignore */
        }
      }
    }
  };
  walk(root);
  return files.sort((a, b) => b.mtime - a.mtime).slice(0, limit).map((f) => f.file);
}
