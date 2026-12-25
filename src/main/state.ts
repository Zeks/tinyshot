import { app, BrowserWindow, Tray, globalShortcut } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, parseSettings, type Settings } from '../shared/settings';
import type { FrozenCursor } from './cursor';

/** Frozen full-display capture taken at hotkey time (clean, no cursor). */
export interface DisplaySnapshot {
  png: Buffer;
}

export interface AppState {
  tray: Tray | null;
  overlayWins: Map<number, BrowserWindow>;
  editorWin: BrowserWindow | null;
  settingsWin: BrowserWindow | null;
  browserWin: BrowserWindow | null;
  settings: Settings;
  currentEditorFile: string;
  /** Frozen snapshots between hotkey and accept/cancel; cleared on either. */
  snapshots: Map<number, DisplaySnapshot>;
  /** Cursor (position, type, bitmap) recorded at hotkey time. */
  frozenCursor: FrozenCursor | null;
}

export function createState(): AppState {
  return {
    tray: null,
    overlayWins: new Map(),
    editorWin: null,
    settingsWin: null,
    browserWin: null,
    settings: { ...DEFAULT_SETTINGS },
    currentEditorFile: '',
    snapshots: new Map(),
    frozenCursor: null,
  };
}

export const renderer = (name: string): string => path.join(__dirname, '..', 'renderer', name, 'index.html');
export const preloadPath = (): string => path.join(__dirname, '..', 'preload', 'index.js');

/** Write via a sibling tmp file + rename, so a kill mid-write never truncates the target. */
export function writeAtomic(target: string, data: Buffer | string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, target);
}

export function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

export function loadSettings(state: AppState): void {
  try {
    state.settings = parseSettings(JSON.parse(fs.readFileSync(settingsPath(), 'utf8')));
  } catch {
    state.settings = { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(state: AppState, next: Settings): void {
  state.settings = parseSettings(next);
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(state.settings, null, 2), 'utf8');
}

export function registerHotkey(state: AppState, showOverlay: () => void): boolean {
  globalShortcut.unregisterAll();
  const ok = globalShortcut.register(state.settings.hotkey, () => void showOverlay());
  if (!ok) console.warn(`hotkey ${state.settings.hotkey} failed to register (already taken?)`);
  return ok;
}
