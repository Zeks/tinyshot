import { app, globalShortcut } from 'electron';
import fs from 'node:fs';
import { tempRoot } from '../shared/naming';
import { createState, loadSettings, registerHotkey } from './state';
import { createTray, openEditor, showOverlay } from './windows';
import { registerIpc } from './ipc';

const state = createState();
const isDev = !app.isPackaged;

app.whenReady().then(() => {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  loadSettings(state);
  // Reverted-canvas stashes only live until relaunch.
  fs.rmSync(tempRoot(state.settings.targetFolder), { recursive: true, force: true });
  registerIpc(state, {
    openEditor: (file, displayId) => openEditor(state, file, displayId),
    showOverlay: () => showOverlay(state),
  });
  createTray(state, (file, displayId) => openEditor(state, file, displayId));
  registerHotkey(state, () => showOverlay(state));
  if (isDev) console.log('TinyShot dev mode — hotkey:', state.settings.hotkey);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  /* Stay in the tray; Quit comes from the tray menu. */
});
