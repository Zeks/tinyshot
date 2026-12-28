import type { Rect } from './shared/geometry.js';
import type { Settings } from './shared/settings.js';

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

declare global {
  interface Window {
    tinyshot: TinyshotApi;
  }
}

export {};

