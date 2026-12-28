import { app, globalShortcut } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { tempRoot } from '../shared/naming';
import { createState, loadSettings, registerHotkey } from './state';
import { createTray, openBrowser, openEditor, showOverlay } from './windows';
import { registerIpc } from './ipc';
import { startCursorGrabber, stopCursorGrabber } from './cursor';

const state = createState();
const isDev = !app.isPackaged;

// Dev runs get their own userData (%APPDATA%\tinyshot-dev) so a dev
// build can never clobber the installed app's settings.json (Q73).
if (isDev) app.setPath('userData', path.join(app.getPath('appData'), 'tinyshot-dev'));

app.whenReady().then(() => {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  loadSettings(state);
  // Warm the cursor-grabber daemon (PowerShell Add-Type compile) so the
  // first hotkey does not pay for it.
  startCursorGrabber();
  // Reverted-canvas stashes only live until relaunch.
  fs.rmSync(tempRoot(state.settings.targetFolder), { recursive: true, force: true });
  // Legacy flat files once mapped their canvases to <parent of target>/canvases
  // (parseScreenshotPath used dirname(dirname(file))); fold those strays into
  // <target>/canvases so their scenes resolve again.
  const strayCanvases = path.join(path.dirname(state.settings.targetFolder), 'canvases');
  try {
    const dest = path.join(state.settings.targetFolder, 'canvases');
    for (const name of fs.readdirSync(strayCanvases)) {
      if (!/_canvas(\..*)?\.(png|json)$/i.test(name)) continue;
      const target = path.join(dest, name);
      if (!fs.existsSync(target)) {
        fs.mkdirSync(dest, { recursive: true });
        fs.renameSync(path.join(strayCanvases, name), target);
      }
    }
  } catch { /* no stray canvases */ }
  registerIpc(state, {
    openEditor: (file, displayId, viaBrowser, freshCapture) => openEditor(state, file, displayId, viaBrowser, freshCapture),
    showOverlay: () => showOverlay(state),
    openBrowser: (s) => openBrowser(s),
  });
  createTray(state, (file, displayId) => openEditor(state, file, displayId), openBrowser);
  registerHotkey(state, () => showOverlay(state));
  if (isDev) console.log('TinyShot dev mode — hotkey:', state.settings.hotkey);
});

app.on('will-quit', () => { globalShortcut.unregisterAll(); stopCursorGrabber(); });
app.on('window-all-closed', () => {
  /* Stay in the tray; Quit comes from the tray menu. */
});
