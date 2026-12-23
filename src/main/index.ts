import { app, BrowserWindow, ClipboardItem, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { buildScreenshotPath, canvasPathFor, refCandidates, scenePathFor, scrapPathFor, tempPathFor, tempRoot } from '../shared/naming';
import { extractChunk, injectChunk } from './pngChunk';
import { DEFAULT_SETTINGS, parseSettings, type Settings } from '../shared/settings';
import type { Rect } from '../shared/geometry';

const isDev = !app.isPackaged;
const renderer = (name: string): string => path.join(__dirname, '..', 'renderer', name, 'index.html');

let tray: Tray | null = null;
const overlayWins = new Map<number, BrowserWindow>();
let editorWin: BrowserWindow | null = null;
let settingsWin: BrowserWindow | null = null;
let settings: Settings = { ...DEFAULT_SETTINGS };
let currentEditorFile = '';

/** Write via a sibling tmp file + rename, so a kill mid-write never truncates the target. */
function writeAtomic(target: string, data: Buffer | string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, target);
}

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings(): void {
  try {
    settings = parseSettings(JSON.parse(fs.readFileSync(settingsPath(), 'utf8')));
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next: Settings): void {
  settings = parseSettings(next);
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), 'utf8');
}

function registerHotkey(): void {
  globalShortcut.unregisterAll();
  const ok = globalShortcut.register(settings.hotkey, () => void showOverlay());
  if (!ok) console.warn(`hotkey ${settings.hotkey} failed to register (already taken?)`);
}

function trayIcon(): Electron.NativeImage {
  const png = fs.existsSync(path.join(__dirname, '..', '..', 'build', 'icon.png'))
    ? nativeImage.createFromPath(path.join(__dirname, '..', '..', 'build', 'icon.png'))
    : nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      );
  return png.resize({ width: 16, height: 16 });
}

function createTray(): void {
  tray = new Tray(trayIcon());
  tray.setToolTip('TinyShot');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Editor',
        click: () => {
          const file = currentEditorFile || listRecent(1)[0];
          if (file) openEditor(file);
        },
      },
      {
        label: 'Open Screenshots Folder',
        click: () => {
          const dir = path.join(settings.targetFolder, 'screenshots');
          fs.mkdirSync(dir, { recursive: true });
          void shell.openPath(dir);
        },
      },
      { type: 'separator' },
      { label: 'Settings', click: () => openSettings() },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
}

function openSettings(): void {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 480,
    height: 360,
    title: 'TinyShot Settings',
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'index.js'), contextIsolation: true, nodeIntegration: false },
  });
  settingsWin.on('closed', () => (settingsWin = null));
  void settingsWin.loadFile(renderer('settings'));
}

function showOverlay(): void {
  if (overlayWins.size) return;
  // One window per display (mixed sizes/DPI make a single spanning window unreliable).
  // Mouse events are broadcast between windows in virtual-screen coordinates.
  for (const display of screen.getAllDisplays()) {
    const win = new BrowserWindow({
      ...display.bounds,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      focusable: true,
      webPreferences: { preload: path.join(__dirname, '..', 'preload', 'index.js'), contextIsolation: true, nodeIntegration: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.on('closed', () => overlayWins.delete(display.id));
    overlayWins.set(display.id, win);
    void win.loadFile(renderer('overlay')).then(() => {
      win.webContents.send('overlay:init', { origin: { x: display.bounds.x, y: display.bounds.y } });
    });
    win.show();
  }
  overlayWins.get(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id)?.focus();
}

async function displaySource(display: Electron.Display) {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) },
  });
  return sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
}

/** Composite per-display patches into one PNG via a hidden canvas window. */
async function stitchPatches(patches: { dataUrl: string; dx: number; dy: number; dw: number; dh: number }[], width: number, height: number): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width: 1, height: 1, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  await win.loadURL(`data:text/html,<canvas id="c" width="${width}" height="${height}"></canvas><script>window.stitch=async(p)=>{const c=document.getElementById('c'),x=c.getContext('2d');for(const q of p){const i=new Image();await new Promise(r=>{i.onload=r;i.src=q.dataUrl;});x.drawImage(i,q.dx,q.dy,q.dw,q.dh);}return c.toDataURL();};</script>`);
  const dataUrl = await win.webContents.executeJavaScript(`window.stitch(${JSON.stringify(patches)})`);
  win.destroy();
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

async function captureAndSave(rect: Rect): Promise<{ file: string; displayId: number }> {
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
    file = buildScreenshotPath(settings.targetFolder, now, `${String(now.getMilliseconds()).padStart(3, '0')}-${randomBytes(3).toString('hex')}`);
  } while (fs.existsSync(file));
  writeAtomic(file, png);
  return { file, displayId };
}

function openEditor(file: string, displayId?: number): void {
  currentEditorFile = file;
  const width = 1100;
  const height = 800;
  // Open on the display the screenshot was taken on, not the primary/last-used one.
  const display = screen.getAllDisplays().find((d) => d.id === displayId) ?? screen.getPrimaryDisplay();
  const x = Math.max(display.bounds.x, display.bounds.x + Math.floor((display.bounds.width - width) / 2));
  const y = Math.max(display.bounds.y, display.bounds.y + Math.floor((display.bounds.height - height) / 2));
  if (editorWin && !editorWin.isDestroyed()) {
    editorWin.setBounds({ x, y, width, height });
    editorWin.show();
    editorWin.focus();
    editorWin.webContents.send('editor:init', { file });
    return;
  }
  editorWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    title: 'TinyShot Editor',
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'index.js'), contextIsolation: true, nodeIntegration: false },
  });
  editorWin.on('closed', () => (editorWin = null));
  // Flush the queued save before the window really closes: ask the renderer,
  // wait for its ack, then close (3s safety net if the renderer is gone).
  let flushing = false;
  editorWin.on('close', (e) => {
    if (flushing) return;
    flushing = true;
    e.preventDefault();
    let done = false;
    const finish = (): void => { if (done) return; done = true; editorWin?.close(); };
    ipcMain.once('editor:flushed', finish);
    setTimeout(finish, 3000);
    editorWin?.webContents.send('editor:flush');
  });
  void editorWin.loadFile(renderer('editor')).then(() => editorWin?.webContents.send('editor:init', { file }));
}

function listRecent(limit: number): string[] {
  const root = path.join(settings.targetFolder, 'screenshots');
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

function registerIpc(): void {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:save', (_e, next: Settings) => {
    saveSettings(next);
    registerHotkey();
    return settings;
  });
  ipcMain.handle('settings:pickFolder', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    return res.canceled ? null : res.filePaths[0];
  });
  ipcMain.handle('overlay:capture', async (_e, args: { rect: Rect; origin: { x: number; y: number } }) => {
    try {
      const { file, displayId } = await captureAndSave({ x: args.rect.x + args.origin.x, y: args.rect.y + args.origin.y, width: args.rect.width, height: args.rect.height });
      openEditor(file, displayId);
      return file;
    } catch (err) {
      console.error('capture failed', err);
      return null;
    } finally {
      // Always close: a failed capture must not leave the hotkey dead.
      overlayWins.forEach((w) => w.close());
    }
  });
  ipcMain.handle('overlay:close', () => overlayWins.forEach((w) => w.close()));
  ipcMain.on('editor:close', () => editorWin?.close());
  ipcMain.on('overlay:mouse', (e, msg: { type: string; x: number; y: number }) => {
    overlayWins.forEach((w) => { if (w.webContents.id !== e.sender.id) w.webContents.send('overlay:mouse', msg); });
  });
  ipcMain.handle('editor:listRecent', (_e, limit: number) => listRecent(typeof limit === 'number' ? limit : 100));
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
    if (!/^[\w-]+$/.test(ref.stem) || (ref.dateFolder && !/^\d{8}$/.test(ref.dateFolder))) return null;
    for (const candidate of refCandidates(settings.targetFolder, ref.stem, ref.dateFolder)) {
      if (fs.existsSync(candidate)) return readDataUrl(candidate);
    }
    const scrapDir = ref.dateFolder
      ? path.join(settings.targetFolder, 'scrap', 'screenshots', ref.dateFolder)
      : path.join(settings.targetFolder, 'scrap', 'screenshots');
    try {
      const match = fs.readdirSync(scrapDir).find((name) => new RegExp(`^${ref.stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d+\\.png$`, 'i').test(name));
      if (match) return readDataUrl(path.join(scrapDir, match));
    } catch { /* no scrap dir */ }
    return null;
  });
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
  ipcMain.handle('editor:readScene', (_e, file: string) => {
    const target = scenePathFor(file);
    return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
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
  ipcMain.handle('editor:currentFile', () => currentEditorFile);
  // Ctrl+C writes the flattened PNG (for external pasting) plus, when a
  // scene payload is given, a TinyShot iTXt chunk carrying the draw
  // instructions + UUID — Ctrl+V prefers those over the pixels.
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

app.whenReady().then(() => {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  loadSettings();
  // Reverted-canvas stashes only live until relaunch.
  fs.rmSync(tempRoot(settings.targetFolder), { recursive: true, force: true });
  registerIpc();
  createTray();
  registerHotkey();
  if (isDev) console.log('TinyShot dev mode — hotkey:', settings.hotkey);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  /* Stay in the tray; Quit comes from the tray menu. */
});
