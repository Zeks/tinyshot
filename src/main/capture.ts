import { BrowserWindow, desktopCapturer, nativeImage, screen } from 'electron';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { Rect } from '../shared/geometry';
import { buildScreenshotPath, canvasPathFor, scenePathFor } from '../shared/naming';
import { writeAtomic, type AppState, type DisplaySnapshot } from './state';
import { captureCursor, type FrozenCursor } from './cursor';

export async function displaySource(display: Electron.Display) {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) },
  });
  return sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
}

/** Freeze every display at hotkey time (clean, no cursor); accept crops from these. */
export async function captureDisplays(state: AppState): Promise<void> {
  // Record the cursor first: position, type and bitmap as of the hotkey press.
  state.frozenCursor = (await captureCursor()) ?? (() => {
    const p = screen.getCursorScreenPoint();
    return { x: p.x, y: p.y, type: 'arrow', png: null, hotspot: { x: 0, y: 0 }, width: 32, height: 32, scaleFactor: screen.getDisplayNearestPoint(p).scaleFactor, mono: false } satisfies FrozenCursor;
  })();
  state.snapshots.clear();
  // Parallel: each displaySource() is a full desktopCapturer round-trip.
  const results = await Promise.all(screen.getAllDisplays().map(async (display) => {
    try {
      const source = await displaySource(display);
      return source ? [display.id, { png: source.thumbnail.toPNG() }] as const : null;
    } catch {
      return null;
    }
  }));
  for (const result of results) if (result) state.snapshots.set(result[0], result[1]);
}

export function clearSnapshots(state: AppState): void {
  state.snapshots.clear();
  state.frozenCursor = null;
}

/** Composite the frozen cursor bitmap onto a cropped PNG at its frozen position. */
async function withCursor(png: Buffer, frozen: FrozenCursor, rect: Rect, scale: number): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width: 1, height: 1, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  // encodeURIComponent: the `#` in '#fff'/'#000' would truncate the data URL.
  await win.loadURL('data:text/html,' + encodeURIComponent(`<canvas id="c"></canvas><script>
    window.paint=async(png,cursorPng,dx,dy,dw,dh,hotx,hoty,mono)=>{
      const c=document.getElementById('c'),x=c.getContext('2d');
      const i=new Image(); await new Promise(r=>{i.onload=r;i.src='data:image/png;base64,'+png;});
      c.width=i.naturalWidth; c.height=i.naturalHeight; x.drawImage(i,0,0);
      if(cursorPng){
        const ci=new Image(); await new Promise(r=>{ci.onload=r;ci.src='data:image/png;base64,'+cursorPng;});
        if(mono) x.globalCompositeOperation='difference';
        x.drawImage(ci, dx-hotx, dy-hoty, dw, dh);
        x.globalCompositeOperation='source-over';
      } else {
        const s=dw/32; x.beginPath();
        x.moveTo(dx,dy); x.lineTo(dx+12*s,dy+12*s); x.lineTo(dx+12*s,dy+13*s); x.lineTo(dx+4*s,dy+14*s);
        x.lineTo(dx+5*s,dy+16*s); x.lineTo(dx+8*s,dy+19*s); x.lineTo(dx+10*s,dy+18*s); x.lineTo(dx+7*s,dy+13*s); x.lineTo(dx,dy+13*s); x.closePath();
        x.fillStyle='#fff'; x.fill(); x.strokeStyle='#000'; x.lineWidth=Math.max(1,s); x.stroke();
      }
      return c.toDataURL();};</script>`));
  const ratio = scale / frozen.scaleFactor;
  const dataUrl = await win.webContents.executeJavaScript(
    `window.paint(${JSON.stringify(png.toString('base64'))}, ${JSON.stringify(frozen.png?.toString('base64') ?? null)}, ${JSON.stringify((frozen.x - rect.x) * scale)}, ${JSON.stringify((frozen.y - rect.y) * scale)}, ${JSON.stringify(frozen.width * ratio)}, ${JSON.stringify(frozen.height * ratio)}, ${JSON.stringify(frozen.hotspot.x * ratio)}, ${JSON.stringify(frozen.hotspot.y * ratio)}, ${JSON.stringify(frozen.mono)})`,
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
  const frozen = state.frozenCursor;
  if (hits.length <= 1) {
    const display = hits[0] ?? screen.getPrimaryDisplay();
    const snap = snapshotFor(state, display);
    if (snap) {
      png = await cropFromSnapshot(snap, display, rect);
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
    if (withCursorFlag && frozen) png = await withCursor(png, frozen, rect, display.scaleFactor);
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
      patches.push({ dataUrl: patch.toDataURL(), dx: Math.round((ix - rect.x) * scale), dy: Math.round((iy - rect.y) * scale), dw: Math.round(iw * scale), dh: Math.round(ih * scale) });
    }
    png = await stitchPatches(patches, Math.round(rect.width * scale), Math.round(rect.height * scale));
    if (withCursorFlag && frozen) png = await withCursor(png, frozen, rect, scale);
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

const mtimeMs = (p: string): number => {
  try { return fs.statSync(p).mtimeMs; } catch { return 0; }
};

/**
 * Flow freshness: the newest of the original, its `_canvas.png` and its
 * scene JSON. Edits only write the canvas files, so an old screenshot
 * opened from the browser stays where it was until first edited — then
 * its canvas mtime lifts it to the front of the flow.
 */
export function flowFreshness(file: string): number {
  return Math.max(mtimeMs(file), mtimeMs(canvasPathFor(file)), mtimeMs(scenePathFor(file)));
}

export function listRecent(state: AppState, limit: number): string[] {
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
        files.push({ file: full, mtime: flowFreshness(full) });
      }
    }
  };
  walk(path.join(state.settings.targetFolder, 'screenshots'));
  // Legacy flat files live directly in the target folder (Windows' own
  // `Screenshot YYYY-MM-DD hhmmss.png`): they belong in the flow too, or a
  // browser-opened one is installed only until the next refreshFlow().
  try {
    for (const e of fs.readdirSync(state.settings.targetFolder, { withFileTypes: true })) {
      if (e.isFile() && e.name.toLowerCase().endsWith('.png')) {
        const full = path.join(state.settings.targetFolder, e.name);
        files.push({ file: full, mtime: flowFreshness(full) });
      }
    }
  } catch { /* no target folder */ }
  return files.sort((a, b) => b.mtime - a.mtime).slice(0, limit).map((f) => f.file);
}
