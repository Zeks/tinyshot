import { app, globalShortcut } from 'electron';
import fs from 'node:fs';
import { tempRoot } from '../shared/naming';
import { createState, loadSettings, registerHotkey } from './state';
import { createTray, openBrowser, openEditor, showOverlay } from './windows';
import { registerIpc } from './ipc';
import { startCursorGrabber, stopCursorGrabber } from './cursor';

const state = createState();
const isDev = !app.isPackaged;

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
  registerIpc(state, {
    openEditor: (file, displayId, viaBrowser) => openEditor(state, file, displayId, viaBrowser),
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
