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
  saveEditor(args: { file: string; dataUrl: string }): Promise<void>;
  copyImage(dataUrl: string): Promise<void>;
  onOverlayInit(cb: (args: { scaleFactor: number; displayId: number }) => void): void;
  onEditorInit(cb: (args: { file: string }) => void): void;
}

declare global {
  interface Window {
    tinyshot: TinyshotApi;
  }
}

export {};
