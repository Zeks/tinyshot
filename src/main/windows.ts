import { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { preloadPath, renderer, type AppState } from './state.js';
import { captureDisplays, listRecent } from './capture.js';
import { listTopWindows } from './topWindows.js';

export function trayIcon(): Electron.NativeImage {
  const png = fs.existsSync(path.join(__dirname, '..', '..', 'build', 'icon.png'))
    ? nativeImage.createFromPath(path.join(__dirname, '..', '..', 'build', 'icon.png'))
    : nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      );
  return png.resize({ width: 16, height: 16 });
}

export function createTray(state: AppState, openEditor: (file: string, displayId?: number) => void, openBrowser: (state: AppState) => void): void {
  state.tray = new Tray(trayIcon());
  state.tray.setToolTip('TinyShot');
  state.tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Editor',
        click: () => {
          const file = state.currentEditorFile || listRecent(state, 1)[0];
          if (file) openEditor(file);
        },
      },
      { label: 'Browse Screenshots', click: () => openBrowser(state) },
      {
        label: 'Open Screenshots Folder',
        click: () => {
          const dir = path.join(state.settings.targetFolder, 'screenshots');
          fs.mkdirSync(dir, { recursive: true });
          void shell.openPath(dir);
        },
      },
      {
        // The managed root: screenshots/, canvases/, uploads/, scrap/ and
        // temp/ all live under it (unlike the screenshots/ subfolder above).
        label: 'Open Managed Folder',
        click: () => {
          fs.mkdirSync(state.settings.targetFolder, { recursive: true });
          void shell.openPath(state.settings.targetFolder);
        },
      },
      { type: 'separator' },
      { label: 'Settings', click: () => openSettings(state) },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
}

export function openBrowser(state: AppState): void {
  if (state.browserWin && !state.browserWin.isDestroyed()) {
    state.browserWin.show();
    state.browserWin.focus();
    return;
  }
  state.browserWin = new BrowserWindow({
    width: 1100,
    height: 760,
    autoHideMenuBar: true,
    title: 'TinyShot Browser',
    webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false },
  });
  state.browserWin.on('closed', () => (state.browserWin = null));
  void state.browserWin.loadFile(renderer('browser'));
}

export function openSettings(state: AppState): void {
  if (state.settingsWin && !state.settingsWin.isDestroyed()) {
    state.settingsWin.show();
    state.settingsWin.focus();
    return;
  }
  state.settingsWin = new BrowserWindow({
    width: 480,
    height: 440,
    autoHideMenuBar: true,
    title: 'TinyShot Settings',
    webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false },
  });
  state.settingsWin.on('closed', () => (state.settingsWin = null));
  void state.settingsWin.loadFile(renderer('settings'));
}

export async function showOverlay(state: AppState): Promise<void> {
  if (state.overlayWins.size) return;
  // Freeze every display and create the windows at once: the windows show
  // immediately (dark, empty) and the snapshot is sent as soon as both the
  // page load and the capture finish. The overlay paints over static
  // snapshots, never the live desktop. One window per display (mixed
  // sizes/DPI make a single spanning window unreliable); mouse events are
  // broadcast between windows in virtual-screen coordinates.
  const capturePromise = captureDisplays(state).catch((err) => console.error('capture failed', err));
  // Top-level windows as of the hotkey, for hover-snap (Q78). Enumerate
  // before the overlay windows are shown so they never list themselves.
  const windowsPromise = listTopWindows().catch(() => []);
  const loads: Promise<void>[] = [];
  for (const display of screen.getAllDisplays()) {
    const win = new BrowserWindow({
      ...display.bounds,
      show: false,
      frame: false,
      transparent: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      focusable: true,
      webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    // The constructor alone clamps the window to the display's work area
    // (48px taskbar strip), squashing the full-bounds snapshot into a
    // shorter viewport; a second setBounds sticks at the full bounds.
    // Re-apply after load too, before the window is shown.
    win.setBounds(display.bounds);
    win.on('closed', () => state.overlayWins.delete(display.id));
    state.overlayWins.set(display.id, win);
    loads.push(win.loadFile(renderer('overlay')).then(() => { win.setBounds(display.bounds); }));
    // Do NOT show yet: desktopCapturer photographs the screen, so a shown
    // window would be captured as part of its own snapshot (gray on gray).
  }
  const [, topWindows] = await Promise.all([capturePromise, windowsPromise, ...loads]);
  for (const win of state.overlayWins.values()) win.show();
  state.overlayWins.get(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id)?.focus();
  for (const display of screen.getAllDisplays()) {
    const win = state.overlayWins.get(display.id);
    if (!win || win.isDestroyed()) continue;
    const snap = state.snapshots.get(display.id);
    const fc = state.frozenCursor;
    win.webContents.send('overlay:init', {
      origin: { x: display.bounds.x, y: display.bounds.y },
      bounds: { width: display.bounds.width, height: display.bounds.height },
      dataUrl: snap ? `data:image/png;base64,${snap.png.toString('base64')}` : null,
      // Cursor as recorded at hotkey time, display-local DIP.
      cursor: fc ? { x: fc.x - display.bounds.x, y: fc.y - display.bounds.y } : null,
      cursorPng: fc?.png ? `data:image/png;base64,${fc.png.toString('base64')}` : null,
      cursorHotspot: fc ? fc.hotspot : { x: 0, y: 0 },
      cursorSize: fc ? { width: fc.width, height: fc.height } : { width: 32, height: 32 },
      cursorScaleFactor: fc?.scaleFactor ?? display.scaleFactor,
      cursorType: fc?.type ?? 'arrow',
      cursorMono: fc?.mono ?? false,
      scaleFactor: display.scaleFactor,
      withCursor: state.settings.captureWithCursor,
      windows: topWindows,
    });
  }
}

export function openEditor(state: AppState, file: string, displayId?: number, viaBrowser = false, freshCapture = false): void {
  state.currentEditorFile = file;
  // Open on the display the screenshot was taken on, not the primary/last-used one.
  const display = screen.getAllDisplays().find((d) => d.id === displayId) ?? screen.getPrimaryDisplay();
  // A fresh capture always enters fullscreen (Q79); tray/browser opens keep
  // the 1100x800 window.
  const width = freshCapture ? display.bounds.width : 1100;
  const height = freshCapture ? display.bounds.height : 800;
  const x = freshCapture ? display.bounds.x : Math.max(display.bounds.x, display.bounds.x + Math.floor((display.bounds.width - width) / 2));
  const y = freshCapture ? display.bounds.y : Math.max(display.bounds.y, display.bounds.y + Math.floor((display.bounds.height - height) / 2));
  if (state.editorWin && !state.editorWin.isDestroyed()) {
    state.editorWin.setBounds({ x, y, width, height });
    if (freshCapture) state.editorWin.setFullScreen(true);
    state.editorWin.show();
    state.editorWin.focus();
    state.editorWin.webContents.send('editor:init', { file, viaBrowser, freshCapture });
    return;
  }
  state.editorWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    autoHideMenuBar: true,
    title: 'TinyShot Editor',
    webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false },
  });
  if (freshCapture) state.editorWin.setFullScreen(true);
  state.editorWin.on('closed', () => (state.editorWin = null));
  // Flush the queued save before the window really closes: ask the renderer,
  // wait for its ack, then close (3s safety net if the renderer is gone).
  let flushing = false;
  state.editorWin.on('close', (e) => {
    if (flushing) return;
    flushing = true;
    e.preventDefault();
    let done = false;
    const finish = (): void => { if (done) return; done = true; state.editorWin?.close(); };
    ipcMain.once('editor:flushed', finish);
    setTimeout(finish, 3000);
    state.editorWin?.webContents.send('editor:flush');
  });
  void state.editorWin.loadFile(renderer('editor')).then(() => state.editorWin?.webContents.send('editor:init', { file, viaBrowser, freshCapture }));
}
