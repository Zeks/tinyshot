import { app, BrowserWindow, ClipboardItem, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron';
import { activateMenuItem, getLastContextMenu, showBrowserContextMenu, showCanvasContextMenu, showFlowContextMenu } from './contextMenus';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { buildTree, listPngs, type BrowserTreeNode } from './browser';
import type { Rect } from '../shared/geometry';
import { CANVAS_FORMAT, parseCanvasEnvelope, parseSemVer } from '../shared/canvasFormat';
import { buildUploadPath, canvasPathFor, flattenedPathFor, isScrapPath, preservedCanvasPathFor, preservedScenePathFor, refCandidates, scenePathFor, scrapPathFor, tempPathFor, unscrapPath } from '../shared/naming';
import type { Settings } from '../shared/settings';
import { extractChunk, injectChunk, pngDimensions } from './pngChunk';
import { captureAndSave, clearSnapshots, listRecent } from './capture';
import { registerHotkey, saveSettings, writeAtomic, type AppState } from './state';

export interface IpcDeps {
  openEditor: (file: string, displayId?: number, viaBrowser?: boolean, freshCapture?: boolean) => void;
  showOverlay: () => void;
  openBrowser: (state: AppState) => void;
}

function registerSettingsIpc(state: AppState, deps: IpcDeps): void {
  ipcMain.handle('settings:get', () => state.settings);
  ipcMain.handle('settings:save', (_e, next: Settings) => {
    saveSettings(state, next);
    return { settings: state.settings, hotkeyOk: registerHotkey(state, deps.showOverlay) };
  });
  ipcMain.handle('settings:pickFolder', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    return res.canceled ? null : res.filePaths[0];
  });
}

function registerOverlayIpc(state: AppState, deps: IpcDeps): void {
  ipcMain.handle('overlay:capture', async (_e, args: { rect: Rect; origin: { x: number; y: number }; withCursor?: boolean }) => {
    try {
      const { file, displayId } = await captureAndSave(state, { x: args.rect.x + args.origin.x, y: args.rect.y + args.origin.y, width: args.rect.width, height: args.rect.height }, args.withCursor !== false);
      deps.openEditor(file, displayId, false, true);
      return file;
    } catch (err) {
      console.error('capture failed', err);
      return null;
    } finally {
      // Always close: a failed capture must not leave the hotkey dead.
      clearSnapshots(state);
      state.overlayWins.forEach((w) => w.close());
    }
  });
  ipcMain.handle('overlay:close', () => {
    clearSnapshots(state);
    state.overlayWins.forEach((w) => w.close());
  });
  ipcMain.on('overlay:cursorPref', (_e, value: unknown) => {
    if (typeof value === 'boolean') saveSettings(state, { ...state.settings, captureWithCursor: value });
  });
  ipcMain.on('editor:close', () => state.editorWin?.close());
  ipcMain.on('overlay:mouse', (e, msg: { type: string; x: number; y: number }) => {
    state.overlayWins.forEach((w) => { if (w.webContents.id !== e.sender.id) w.webContents.send('overlay:mouse', msg); });
  });
}

function registerEditorIpc(state: AppState): void {
  ipcMain.handle('editor:listRecent', (_e, limit: number) => listRecent(state, typeof limit === 'number' ? limit : 100));
  const readDataUrl = (file: string): string => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
  ipcMain.handle('editor:readImage', (_e, file: string) => readDataUrl(file));
  // Load the edited canvas if one exists, else the pristine original.
  ipcMain.handle('editor:loadBase', (_e, file: string) => {
    const canvas = canvasPathFor(file);
    return fs.existsSync(canvas) ? readDataUrl(canvas) : readDataUrl(file);
  });
  ipcMain.handle('editor:readOriginal', (_e, file: string) => readDataUrl(file));
  ipcMain.handle('editor:hasCanvas', (_e, file: string) => fs.existsSync(canvasPathFor(file)));
  // Resolve a `{stem, dateFolder}` image reference: live screenshot first,
  // then the scrapheap (including dedup-renamed `<stem>-N.png` copies).
  ipcMain.handle('editor:resolveRef', (_e, ref: { stem: string; dateFolder: string }) => {
    if (!/^[\w\-() ]+$/.test(ref.stem) || (ref.dateFolder && !/^\d{8}$/.test(ref.dateFolder))) return null;
    for (const candidate of refCandidates(state.settings.targetFolder, ref.stem, ref.dateFolder)) {
      if (fs.existsSync(candidate)) return readDataUrl(candidate);
    }
    for (const sub of ['screenshots', 'uploads'] as const) {
      const scrapDir = ref.dateFolder
        ? path.join(state.settings.targetFolder, 'scrap', sub, ref.dateFolder)
        : path.join(state.settings.targetFolder, 'scrap', sub);
      try {
        const match = fs.readdirSync(scrapDir).find((name) => new RegExp(`^${ref.stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d+\\.png$`, 'i').test(name));
        if (match) return readDataUrl(path.join(scrapDir, match));
      } catch { /* no scrap dir */ }
    }
    return null;
  });
  // External paste (no TinyShot meta): convert the pixels into a durable
  // uploads/YYYYMMDD/upload_*.png carrying a self-referencing TinyShot chunk
  // (single 'paste' item, ref = itself), so future pastes/saves resolve by ref
  // and re-pasting the file rebuilds instructions instead of pixels.
  ipcMain.handle('editor:saveUpload', (_e, dataUrl: string) => {
    const png = Buffer.from(String(dataUrl ?? '').replace(/^data:image\/png;base64,/, ''), 'base64');
    const dims = pngDimensions(png);
    if (!dims) return null;
    let file = '';
    do {
      const now = new Date();
      file = buildUploadPath(state.settings.targetFolder, now, `${String(now.getMilliseconds()).padStart(3, '0')}-${randomBytes(3).toString('hex')}`);
    } while (fs.existsSync(file));
    const parts = file.split(/[\\/]+/);
    const idx = parts.lastIndexOf('uploads');
    const ref = { stem: parts[parts.length - 1].replace(/\.png$/i, ''), dateFolder: idx >= 0 && /^\d{8}$/.test(parts[idx + 1] ?? '') ? parts[idx + 1] : '' };
    const payload = JSON.stringify({
      format: CANVAS_FORMAT, appVersion: app.getVersion(), savedAt: new Date().toISOString(), uuid: randomBytes(16).toString('hex'),
      items: [{ kind: 'paste', x: 0, y: 0, width: dims.width, height: dims.height, scaleX: 1, scaleY: 1, ref }],
    });
    writeAtomic(file, injectChunk(png, 'TinyShot', payload));
    return { ref, width: dims.width, height: dims.height, file };
  });
  ipcMain.handle('editor:readChunk', (_e, file: string) => fs.existsSync(file) ? extractChunk(fs.readFileSync(file), 'TinyShot') : null);
  // Save always writes the _canvas copy; the original screenshot is never altered.
  // The scene JSON beside it keeps the nodes separate so a relaunch rebuilds
  // interactable elements instead of loading the flattened PNG as one image.
  ipcMain.handle('editor:save', (_e, args: { file: string; dataUrl: string; scene?: string }) => {
    // Scene first, then the flattened PNG, each atomically: a kill between
    // them leaves the old PNG with the new scene, never a torn file.
    if (args.scene) writeAtomic(scenePathFor(args.file), args.scene);
    const base64 = args.dataUrl.replace(/^data:image\/png;base64,/, '');
    writeAtomic(canvasPathFor(args.file), Buffer.from(base64, 'base64'));
  });
  ipcMain.handle('editor:appVersion', () => app.getVersion());
  ipcMain.handle('editor:readScene', (_e, file: string) => {
    const target = scenePathFor(file);
    return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  });
  // Breaking (Major-mismatched) canvas: move both the scene JSON and the
  // flattened PNG aside, suffixed by the version that wrote them, so the
  // next save starts a fresh canvas instance from the original screenshot.
  ipcMain.handle('editor:preserveIncompatible', (_e, args: { file: string; writtenVersion: string }) => {
    if (!parseSemVer(args.writtenVersion)) return;
    const move = (src: string, dest: string): void => {
      if (!fs.existsSync(src)) return;
      let target = dest;
      if (fs.existsSync(target)) {
        const base = dest.replace(/\.(json|png)$/i, '');
        const ext = dest.slice(base.length);
        let n = 1;
        while (fs.existsSync(`${base}-${n}${ext}`)) n++;
        target = `${base}-${n}${ext}`;
      }
      fs.renameSync(src, target);
    };
    move(scenePathFor(args.file), preservedScenePathFor(args.file, args.writtenVersion));
    move(canvasPathFor(args.file), preservedCanvasPathFor(args.file, args.writtenVersion));
  });
  ipcMain.handle('editor:saveAs', async (_e, args: { file: string; dataUrl: string }) => {
    const res = await dialog.showSaveDialog({
      defaultPath: canvasPathFor(args.file),
      filters: [{ name: 'PNG image', extensions: ['png'] }],
    });
    if (res.canceled || !res.filePath) return null;
    const base64 = args.dataUrl.replace(/^data:image\/png;base64,/, '');
    writeAtomic(res.filePath, Buffer.from(base64, 'base64'));
    return res.filePath;
  });
  ipcMain.handle('editor:deleteCanvas', (_e, file: string) => {
    fs.rmSync(canvasPathFor(file), { force: true });
    fs.rmSync(scenePathFor(file), { force: true });
  });
  ipcMain.handle('editor:copyFiles', (_e, files: string[], mode?: string) => copyFilesToClipboard(files, mode === 'original' ? 'original' : 'canvas'));
  // Flatten copy (Q75): pixel-only backup of the current canvas under
  // flattened/, mirroring the source layout. The _canvas.png pixels win
  // when present (the renderer flushes the open file first); otherwise
  // the pristine original is the only pixels there are.
  ipcMain.handle('editor:flattenCopy', (_e, files: string[]) => {
    let last: string | null = null;
    for (const file of Array.isArray(files) ? files : []) {
      if (typeof file !== 'string' || !fs.existsSync(file)) continue;
      const canvas = canvasPathFor(file);
      const dest = flattenedPathFor(file);
      writeAtomic(dest, fs.readFileSync(fs.existsSync(canvas) ? canvas : file));
      last = dest;
    }
    // Reveal the copy in Explorer (folder opened, file selected); with a
    // multi-select the last written copy is the one left selected.
    // `shell.showItemInFolder` opened no window in this Electron/Win11
    // combo, so use explorer.exe /select directly.
    if (last) execFile('explorer.exe', [`/select,${last}`], () => {});
    return last;
  });
  ipcMain.handle('editor:scrap', (_e, file: string) => {
    const move = (src: string, kind: 'screenshot' | 'canvas' | 'scene'): void => {
      if (!fs.existsSync(src)) return;
      let dest = scrapPathFor(file, kind);
      if (fs.existsSync(dest)) {
        const base = dest.replace(/\.png$/i, '');
        let n = 1;
        while (fs.existsSync(`${base}-${n}.png`)) n++;
        dest = `${base}-${n}.png`;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(src, dest);
    };
    move(file, 'screenshot');
    move(canvasPathFor(file), 'canvas');
    move(scenePathFor(file), 'scene');
    fs.rmSync(tempPathFor(file), { force: true });
  });
  ipcMain.handle('editor:hasStash', (_e, file: string) => fs.existsSync(tempPathFor(file)));
  ipcMain.handle('editor:flowMenu', (e, args) => { const win = BrowserWindow.fromWebContents(e.sender); if (win) showFlowContextMenu(win, args); });
  ipcMain.handle('editor:canvasMenu', (e, args) => { const win = BrowserWindow.fromWebContents(e.sender); if (win) showCanvasContextMenu(win, args); });
  ipcMain.handle('menu:last', () => getLastContextMenu());
  ipcMain.handle('menu:activate', (_e, label: string) => activateMenuItem(label));
  ipcMain.handle('editor:stash', (_e, args: { file: string; json: string }) => {
    const target = tempPathFor(args.file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, args.json, 'utf8');
  });
  ipcMain.handle('editor:readStash', (_e, file: string) => {
    const target = tempPathFor(file);
    return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  });
  ipcMain.handle('editor:clearStash', (_e, file: string) => fs.rmSync(tempPathFor(file), { force: true }));
  ipcMain.handle('editor:currentFile', () => state.currentEditorFile);
}

function registerClipboardIpc(): void {
  // Ctrl+C writes the flattened PNG (for external pasting) plus, when a
  // scene payload is given, a TinyShot iTXt chunk carrying the draw
  // instructions + UUID — Ctrl+V prefers those over the pixels. Windows
  // re-encodes clipboard PNGs through DIB and drops ancillary chunks, so
  // the payload is also written as a custom format, which survives.
  ipcMain.handle('editor:copy', async (_e, args: { dataUrl: string; payload?: string }) => {
    let png = Buffer.from(args.dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
    if (args.payload) png = injectChunk(png, 'TinyShot', args.payload);
    await clipboard.write([new ClipboardItem({
      'image/png': new Blob([png], { type: 'image/png' }),
      ...(args.payload ? { 'application/x-tinyshot-scene': args.payload } : {}),
    })]);
  });
  ipcMain.handle('editor:readClipboard', async (): Promise<{ dataUrl: string | null; payload: string | null }> => {
    let dataUrl: string | null = null;
    let payload: string | null = null;
    for (const item of await clipboard.read()) {
      const sceneType = item.types.find((t) => t.includes('application/x-tinyshot-scene'));
      if (!payload && sceneType) {
        const v = (await item.getType(sceneType)) as Blob | string;
        payload = typeof v === 'string' ? v : await v.text();
      }
      if (!dataUrl && item.types.includes('image/png')) {
        const png = Buffer.from(new Uint8Array(await (await item.getType('image/png')).arrayBuffer()));
        dataUrl = `data:image/png;base64,${png.toString('base64')}`;
        if (!payload) payload = extractChunk(png, 'TinyShot');
      }
    }
    return { dataUrl, payload };
  });
}

function registerBrowserIpc(state: AppState, deps: IpcDeps): void {
  ipcMain.handle('browser:menu', (e, args) => { const win = BrowserWindow.fromWebContents(e.sender); if (win) showBrowserContextMenu(win, args); });
  ipcMain.handle('browser:openWindow', () => deps.openBrowser(state));
  ipcMain.handle('browser:root', () => state.settings.targetFolder);
  ipcMain.handle('browser:tree', (): BrowserTreeNode[] => buildTree(state.settings.targetFolder));
  ipcMain.handle('browser:list', (_e, dir: string) => {
    // Only ever list under the target folder (untrusted renderer input).
    const root = path.resolve(state.settings.targetFolder);
    const target = path.resolve(String(dir ?? ''));
    if (target !== root && !target.startsWith(root + path.sep)) return [];
    return listPngs(target);
  });
  const thumbCache = new Map<string, string>();
  ipcMain.handle('browser:thumb', (_e, args: { file: string; width: number }) => {
    const width = Math.min(600, Math.max(40, Math.round(args.width) || 180));
    const key = `${args.file}|${width}`;
    const hit = thumbCache.get(key);
    if (hit) return hit;
    if (!fs.existsSync(args.file)) return null;
    const img = nativeImage.createFromPath(args.file);
    if (img.isEmpty()) return null;
    const dataUrl = img.resize({ width }).toDataURL();
    if (thumbCache.size > 500) thumbCache.clear();
    thumbCache.set(key, dataUrl);
    return dataUrl;
  });
  ipcMain.handle('browser:open', (_e, file: string) => {
    if (typeof file === 'string' && fs.existsSync(file)) deps.openEditor(file, undefined, true);
  });
  // Ctrl+C in the browser: flattened pixels of the first selection (for
  // external apps) plus a draw-instruction payload of every selection as
  // 'paste' refs, so Ctrl+V in any canvas rebuilds them by reference.
  ipcMain.handle('browser:copy', (_e, files: string[]) => copyFilesToClipboard(files, 'original'));
  ipcMain.handle('browser:reveal', (_e, file: string) => {
    if (typeof file === 'string' && fs.existsSync(file)) shell.showItemInFolder(file);
  });
  ipcMain.handle('browser:copyPath', (_e, file: string) => {
    if (typeof file === 'string' && fs.existsSync(file)) clipboard.writeText(file);
  });
  // Permanent delete of an already-scrapped file + its scrapped canvas/scene
  // (including dedup `-N` variants). Refuses live files and paths outside root.
  ipcMain.handle('browser:deletePermanently', (_e, file: string) => {
    if (typeof file !== 'string' || !isScrapPath(file) || !fs.existsSync(file)) return;
    const root = path.resolve(state.settings.targetFolder);
    const target = path.resolve(file);
    if (target !== root && !target.startsWith(root + path.sep)) return;
    const rmVariants = (dest: string): void => {
      fs.rmSync(dest, { force: true });
      const m = dest.match(/^(.*)\.(png|json)$/i);
      if (!m) return;
      for (let n = 1; fs.existsSync(`${m[1]}-${n}.${m[2]}`); n++) fs.rmSync(`${m[1]}-${n}.${m[2]}`, { force: true });
    };
    // Dedup renames `<stem>-N.png` share the original stem's canvas/scene.
    const liveBase = unscrapPath(file).replace(/(-\d+)(\.png)$/i, '$2');
    fs.rmSync(file, { force: true });
    rmVariants(scrapPathFor(liveBase, 'canvas'));
    rmVariants(scrapPathFor(liveBase, 'scene'));
    fs.rmSync(tempPathFor(liveBase), { force: true });
  });
}

/** Pixels of the first file + draw-instruction payload of all files, so
 *  Ctrl+V in any canvas rebuilds them. `canvas` (the default, flow Copy /
 *  Ctrl+C) copies the edited canvas: the flattened `_canvas.png` pixels and
 *  the scene items (base demoted to a 'paste' ref), falling back to the
 *  original screenshot only when no canvas/scene exists yet. `original`
 *  copies the pristine screenshot as a single 'paste' ref per file. */
export async function copyFilesToClipboard(files: string[], mode: 'canvas' | 'original' = 'canvas'): Promise<void> {
  const valid = (Array.isArray(files) ? files : []).filter((f) => typeof f === 'string' && fs.existsSync(f));
  if (!valid.length) return;
  const fileRef = (file: string): { stem: string; dateFolder: string } => {
    const parts = file.split(/[\\/]+/);
    const idx = Math.max(parts.lastIndexOf('screenshots'), parts.lastIndexOf('uploads'));
    return { stem: parts[parts.length - 1].replace(/\.png$/i, ''), dateFolder: idx >= 0 && /^\d{8}$/.test(parts[idx + 1] ?? '') ? parts[idx + 1] : '' };
  };
  const pasteRefItem = (file: string, png: Buffer): Record<string, unknown> => {
    const dims = pngDimensions(png);
    return { kind: 'paste', x: 0, y: 0, width: dims?.width ?? 1, height: dims?.height ?? 1, scaleX: 1, scaleY: 1, ref: fileRef(file) };
  };
  const items: unknown[] = [];
  let firstPng = fs.readFileSync(valid[0]);
  if (mode === 'original') {
    for (const file of valid) items.push(pasteRefItem(file, fs.readFileSync(file)));
  } else {
    const firstCanvas = canvasPathFor(valid[0]);
    if (fs.existsSync(firstCanvas)) firstPng = fs.readFileSync(firstCanvas);
    for (const file of valid) {
      const scene = scenePathFor(file);
      if (fs.existsSync(scene)) {
        const parsed = parseCanvasEnvelope(fs.readFileSync(scene, 'utf8'), app.getVersion());
        if (parsed.status === 'ok' && parsed.items.length) {
          items.push(...parsed.items.map((it) => (it && typeof it === 'object' && (it as { kind?: unknown }).kind === 'base'
            ? { ...(it as Record<string, unknown>), kind: 'paste', ref: fileRef(file), src: undefined }
            : it)));
          continue;
        }
      }
      const canvas = canvasPathFor(file);
      if (fs.existsSync(canvas)) {
        const png = fs.readFileSync(canvas);
        const dims = pngDimensions(png);
        items.push({ kind: 'paste', x: 0, y: 0, width: dims?.width ?? 1, height: dims?.height ?? 1, scaleX: 1, scaleY: 1, src: `data:image/png;base64,${png.toString('base64')}` });
        continue;
      }
      items.push(pasteRefItem(file, fs.readFileSync(file)));
    }
  }
  const payload = JSON.stringify({ format: CANVAS_FORMAT, appVersion: app.getVersion(), savedAt: new Date().toISOString(), uuid: randomBytes(16).toString('hex'), items });
  await clipboard.write([new ClipboardItem({
    'image/png': new Blob([firstPng], { type: 'image/png' }),
    'application/x-tinyshot-scene': payload,
  })]);
}

export function registerIpc(state: AppState, deps: IpcDeps): void {
  registerSettingsIpc(state, deps);
  registerOverlayIpc(state, deps);
  registerEditorIpc(state);
  registerClipboardIpc();
  registerBrowserIpc(state, deps);
}
