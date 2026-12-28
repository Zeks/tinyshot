import { contextBridge, ipcRenderer } from 'electron';
import type { Rect } from '../shared/geometry';
import type { Settings } from '../shared/settings';

export interface TinyshotApi {
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<{ settings: Settings; hotkeyOk: boolean }>;
  pickFolder(): Promise<string | null>;
  capture(args: { rect: Rect; origin: { x: number; y: number }; withCursor?: boolean }): Promise<string | null>;
  closeOverlay(): Promise<void>;
  setCursorPref(withCursor: boolean): void;
  listRecent(limit: number): Promise<string[]>;
  readImage(file: string): Promise<string>;
  loadBase(file: string): Promise<string>;
  readOriginal(file: string): Promise<string>;
  saveEditor(args: { file: string; dataUrl: string; scene?: string }): Promise<void>;
  appVersion(): Promise<string>;
  readScene(file: string): Promise<string | null>;
  preserveIncompatible(args: { file: string; writtenVersion: string }): Promise<void>;
  saveAs(args: { file: string; dataUrl: string }): Promise<string | null>;
  deleteCanvas(file: string): Promise<void>;
  scrap(file: string): Promise<void>;
  hasStash(file: string): Promise<boolean>;
  stashCanvas(args: { file: string; json: string }): Promise<void>;
  readStash(file: string): Promise<string | null>;
  clearStash(file: string): Promise<void>;
  copyImage(args: { dataUrl: string; payload?: string }): Promise<void>;
  readClipboard(): Promise<{ dataUrl: string | null; payload: string | null }>;
  resolveRef(ref: { stem: string; dateFolder: string }): Promise<string | null>;
  saveUpload(dataUrl: string): Promise<{ ref: { stem: string; dateFolder: string }; width: number; height: number; file: string } | null>;
  readChunk(file: string): Promise<string | null>;
  hasCanvas(file: string): Promise<boolean>;
  openBrowserWindow(): Promise<void>;
  browserRoot(): Promise<string>;
  browserTree(): Promise<{ name: string; path: string; count: number; children: unknown[] }[]>;
  browserList(dir: string): Promise<string[]>;
  browserThumb(args: { file: string; width: number }): Promise<string | null>;
  browserOpen(file: string): Promise<void>;
  browserCopy(files: string[]): Promise<void>;
  browserReveal(file: string): Promise<void>;
  browserCopyPath(file: string): Promise<void>;
  browserDeletePermanently(file: string): Promise<void>;
  copyFiles(files: string[], mode?: 'canvas' | 'original'): Promise<void>;
  flattenCopy(files: string[]): Promise<string | null>;
  flowMenu(args: { file: string; targets: string[]; x: number; y: number; hasStash: boolean }): Promise<void>;
  onFlowMenuAction(cb: (args: { action: string; file: string; targets: string[] }) => void): void;
  canvasMenu(args: { x: number; y: number; count: number }): Promise<void>;
  onCanvasMenuAction(cb: (args: { action: string; x: number; y: number }) => void): void;
  browserMenu(args: { file: string; targets: string[]; x: number; y: number; deletePermanently: boolean }): Promise<void>;
  onBrowserMenuAction(cb: (args: { action: string; file: string; targets: string[] }) => void): void;
  lastContextMenu(): Promise<{ kind: string; x: number; y: number; labels: string[] } | null>;
  activateMenuItem(label: string): Promise<void>;
  onOverlayInit(cb: (args: { origin: { x: number; y: number }; bounds?: { width: number; height: number }; dataUrl: string | null; cursor: { x: number; y: number } | null; cursorPng: string | null; cursorHotspot: { x: number; y: number }; cursorSize: { width: number; height: number }; cursorScaleFactor: number; cursorType: string; cursorMono: boolean; scaleFactor: number; withCursor: boolean; windows?: { x: number; y: number; width: number; height: number; title: string }[] }) => void): void;
  overlayMouse(type: string, x: number, y: number): void;
  onOverlayMouse(cb: (msg: { type: string; x: number; y: number }) => void): void;
  onEditorInit(cb: (args: { file: string; viaBrowser?: boolean; freshCapture?: boolean }) => void): void;
  onFlush(cb: () => void): void;
  flushDone(): void;
  closeEditor(): void;
}

const api: TinyshotApi = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  pickFolder: () => ipcRenderer.invoke('settings:pickFolder'),
  capture: (args) => ipcRenderer.invoke('overlay:capture', args),
  closeOverlay: () => ipcRenderer.invoke('overlay:close'),
  setCursorPref: (withCursor: boolean) => ipcRenderer.send('overlay:cursorPref', withCursor),
  listRecent: (limit) => ipcRenderer.invoke('editor:listRecent', limit),
  readImage: (file) => ipcRenderer.invoke('editor:readImage', file),
  loadBase: (file) => ipcRenderer.invoke('editor:loadBase', file),
  readOriginal: (file) => ipcRenderer.invoke('editor:readOriginal', file),
  saveEditor: (args) => ipcRenderer.invoke('editor:save', args),
  appVersion: () => ipcRenderer.invoke('editor:appVersion'),
  readScene: (file) => ipcRenderer.invoke('editor:readScene', file),
  preserveIncompatible: (args) => ipcRenderer.invoke('editor:preserveIncompatible', args),
  saveAs: (args) => ipcRenderer.invoke('editor:saveAs', args),
  deleteCanvas: (file) => ipcRenderer.invoke('editor:deleteCanvas', file),
  scrap: (file) => ipcRenderer.invoke('editor:scrap', file),
  hasStash: (file) => ipcRenderer.invoke('editor:hasStash', file),
  stashCanvas: (args) => ipcRenderer.invoke('editor:stash', args),
  readStash: (file) => ipcRenderer.invoke('editor:readStash', file),
  clearStash: (file) => ipcRenderer.invoke('editor:clearStash', file),
  copyImage: (args) => ipcRenderer.invoke('editor:copy', args),
  readClipboard: () => ipcRenderer.invoke('editor:readClipboard'),
  resolveRef: (ref) => ipcRenderer.invoke('editor:resolveRef', ref),
  saveUpload: (dataUrl) => ipcRenderer.invoke('editor:saveUpload', dataUrl),
  readChunk: (file) => ipcRenderer.invoke('editor:readChunk', file),
  hasCanvas: (file) => ipcRenderer.invoke('editor:hasCanvas', file),
  openBrowserWindow: () => ipcRenderer.invoke('browser:openWindow'),
  browserRoot: () => ipcRenderer.invoke('browser:root'),
  browserTree: () => ipcRenderer.invoke('browser:tree'),
  browserList: (dir) => ipcRenderer.invoke('browser:list', dir),
  browserThumb: (args) => ipcRenderer.invoke('browser:thumb', args),
  browserOpen: (file) => ipcRenderer.invoke('browser:open', file),
  browserCopy: (files) => ipcRenderer.invoke('browser:copy', files),
  browserReveal: (file) => ipcRenderer.invoke('browser:reveal', file),
  browserCopyPath: (file) => ipcRenderer.invoke('browser:copyPath', file),
  browserDeletePermanently: (file) => ipcRenderer.invoke('browser:deletePermanently', file),
  copyFiles: (files, mode = 'canvas') => ipcRenderer.invoke('editor:copyFiles', files, mode),
  flattenCopy: (files) => ipcRenderer.invoke('editor:flattenCopy', files),
  flowMenu: (args) => ipcRenderer.invoke('editor:flowMenu', args),
  onFlowMenuAction: (cb) => ipcRenderer.on('editor:flowMenuAction', (_e, args) => cb(args)),
  canvasMenu: (args) => ipcRenderer.invoke('editor:canvasMenu', args),
  onCanvasMenuAction: (cb) => ipcRenderer.on('editor:canvasMenuAction', (_e, args) => cb(args)),
  browserMenu: (args) => ipcRenderer.invoke('browser:menu', args),
  onBrowserMenuAction: (cb) => ipcRenderer.on('browser:menuAction', (_e, args) => cb(args)),
  lastContextMenu: () => ipcRenderer.invoke('menu:last'),
  activateMenuItem: (label) => ipcRenderer.invoke('menu:activate', label),
  onOverlayInit: (cb) => ipcRenderer.on('overlay:init', (_e, args) => cb(args)),
  overlayMouse: (type, x, y) => ipcRenderer.send('overlay:mouse', { type, x, y }),
  onOverlayMouse: (cb) => ipcRenderer.on('overlay:mouse', (_e, msg) => cb(msg)),
  onEditorInit: (cb) => ipcRenderer.on('editor:init', (_e, args) => cb(args)),
  onFlush: (cb) => ipcRenderer.on('editor:flush', () => cb()),
  flushDone: () => ipcRenderer.send('editor:flushed'),
  closeEditor: () => ipcRenderer.send('editor:close'),
};

contextBridge.exposeInMainWorld('tinyshot', api);

