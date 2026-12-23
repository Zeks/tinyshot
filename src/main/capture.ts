import { BrowserWindow, desktopCapturer, screen } from 'electron';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { Rect } from '../shared/geometry';
import { buildScreenshotPath } from '../shared/naming';
import { writeAtomic, type AppState } from './state';

export async function displaySource(display: Electron.Display) {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) },
  });
  return sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
}

/** Composite per-display patches into one PNG via a hidden canvas window. */
export async function stitchPatches(patches: { dataUrl: string; dx: number; dy: number; dw: number; dh: number }[], width: number, height: number): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width: 1, height: 1, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  await win.loadURL(`data:text/html,<canvas id="c" width="${width}" height="${height}"></canvas><script>window.stitch=async(p)=>{const c=document.getElementById('c'),x=c.getContext('2d');for(const q of p){const i=new Image();await new Promise(r=>{i.onload=r;i.src=q.dataUrl;});x.drawImage(i,q.dx,q.dy,q.dw,q.dh);}return c.toDataURL();};</script>`);
  const dataUrl = await win.webContents.executeJavaScript(`window.stitch(${JSON.stringify(patches)})`);
  win.destroy();
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

export async function captureAndSave(state: AppState, rect: Rect): Promise<{ file: string; displayId: number }> {
  const displays = screen.getAllDisplays();
  const hits = displays.filter((d) => rect.x < d.bounds.x + d.bounds.width && rect.x + rect.width > d.bounds.x && rect.y < d.bounds.y + d.bounds.height && rect.y + rect.height > d.bounds.y);
  const displayId = (displays.find((d) => rect.x + rect.width / 2 >= d.bounds.x && rect.x + rect.width / 2 < d.bounds.x + d.bounds.width && rect.y + rect.height / 2 >= d.bounds.y && rect.y + rect.height / 2 < d.bounds.y + d.bounds.height) ?? screen.getPrimaryDisplay()).id;
  let png: Buffer;
  if (hits.length <= 1) {
    const display = hits[0] ?? screen.getPrimaryDisplay();
    const source = await displaySource(display);
    if (!source) throw new Error('no screen source');
    png = source.thumbnail.crop({
      x: Math.round((rect.x - display.bounds.x) * display.scaleFactor),
      y: Math.round((rect.y - display.bounds.y) * display.scaleFactor),
      width: Math.round(rect.width * display.scaleFactor),
      height: Math.round(rect.height * display.scaleFactor),
    }).toPNG();
  } else {
    const scale = Math.max(...hits.map((d) => d.scaleFactor));
    const patches: { dataUrl: string; dx: number; dy: number; dw: number; dh: number }[] = [];
    for (const d of hits) {
      const source = await displaySource(d);
      if (!source) continue;
      const ix = Math.max(rect.x, d.bounds.x);
      const iy = Math.max(rect.y, d.bounds.y);
      const iw = Math.min(rect.x + rect.width, d.bounds.x + d.bounds.width) - ix;
      const ih = Math.min(rect.y + rect.height, d.bounds.y + d.bounds.height) - iy;
      if (iw <= 0 || ih <= 0) continue;
      const patch = source.thumbnail.crop({
        x: Math.round((ix - d.bounds.x) * d.scaleFactor),
        y: Math.round((iy - d.bounds.y) * d.scaleFactor),
        width: Math.round(iw * d.scaleFactor),
        height: Math.round(ih * d.scaleFactor),
      });
      patches.push({ dataUrl: patch.toDataURL(), dx: Math.round((ix - rect.x) * scale), dy: Math.round((iy - rect.y) * scale), dw: Math.round(iw * scale), dh: Math.round(ih * scale) });
    }
    png = await stitchPatches(patches, Math.round(rect.width * scale), Math.round(rect.height * scale));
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
