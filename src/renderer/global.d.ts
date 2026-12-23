import type { Rect } from './shared/geometry.js';
import type { Settings } from './shared/settings.js';

export interface TinyshotApi {
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<Settings>;
  pickFolder(): Promise<string | null>;
  capture(args: { rect: Rect; displayId: number; scaleFactor: number }): Promise<string>;
  closeOverlay(): Promise<void>;
  listRecent(limit: number): Promise<string[]>;
  readImage(file: string): Promise<string>;
  loadBase(file: string): Promise<string>;
  readOriginal(file: string): Promise<string>;
  saveEditor(args: { file: string; dataUrl: string }): Promise<void>;
  saveAs(args: { file: string; dataUrl: string }): Promise<string | null>;
  deleteCanvas(file: string): Promise<void>;
  hasStash(file: string): Promise<boolean>;
  stashCanvas(args: { file: string; json: string }): Promise<void>;
  readStash(file: string): Promise<string | null>;
  clearStash(file: string): Promise<void>;
  copyImage(dataUrl: string): Promise<void>;
  readClipboard(): Promise<string | null>;
  onOverlayInit(cb: (args: { scaleFactor: number; displayId: number }) => void): void;
  onEditorInit(cb: (args: { file: string }) => void): void;
}

declare global {
  interface Window {
    tinyshot: TinyshotApi;
  }
}

export {};
