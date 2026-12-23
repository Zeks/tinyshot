import { contextBridge, ipcRenderer } from 'electron';
import type { Rect } from '../shared/geometry';
import type { Settings } from '../shared/settings';

export interface TinyshotApi {
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<Settings>;
  pickFolder(): Promise<string | null>;
  capture(args: { rect: Rect; displayId: number; scaleFactor: number }): Promise<string>;
  closeOverlay(): Promise<void>;
  listRecent(limit: number): Promise<string[]>;
  readImage(file: string): Promise<string>;
  saveEditor(args: { file: string; dataUrl: string }): Promise<void>;
  copyImage(dataUrl: string): Promise<void>;
  onOverlayInit(cb: (args: { scaleFactor: number; displayId: number }) => void): void;
  onEditorInit(cb: (args: { file: string }) => void): void;
}

const api: TinyshotApi = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  pickFolder: () => ipcRenderer.invoke('settings:pickFolder'),
  capture: (args) => ipcRenderer.invoke('overlay:capture', args),
  closeOverlay: () => ipcRenderer.invoke('overlay:close'),
  listRecent: (limit) => ipcRenderer.invoke('editor:listRecent', limit),
  readImage: (file) => ipcRenderer.invoke('editor:readImage', file),
  saveEditor: (args) => ipcRenderer.invoke('editor:save', args),
  copyImage: (dataUrl) => ipcRenderer.invoke('editor:copy', dataUrl),
  onOverlayInit: (cb) => ipcRenderer.on('overlay:init', (_e, args) => cb(args)),
  onEditorInit: (cb) => ipcRenderer.on('editor:init', (_e, args) => cb(args)),
};

contextBridge.exposeInMainWorld('tinyshot', api);
