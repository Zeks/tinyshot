import type Konva from 'konva';
import type { Settings } from '../shared/settings.js';
import type { Rect } from '../shared/geometry.js';
import { UndoStack } from '../shared/undoStack.js';
import type { ImageRef, Kind, SceneSnapshot, Serialized, Tool } from './types.js';

/** Konva ships UMD only; loaded via <script src="konva.js"> before this module. */
export const KonvaGlobal = (window as unknown as { Konva: typeof Konva }).Konva;

/** Pan + zoom as left on a file: stage scale/position plus wrap scroll
 *  (pan is scroll, not stage.position — see viewport.ts). */
export interface ViewState {
  scale: number;
  x: number;
  y: number;
  scrollLeft: number;
  scrollTop: number;
}

export interface EditorState {
  tool: Tool;
  currentFile: string;
  /** Last pan/zoom per file, restored when switching back to it in the flow. */
  viewByFile: Map<string, ViewState>;
  /** True only while the open file arrived via `browser:open`; cleared by any other open. */
  viaBrowser: boolean;
  baseImage: HTMLImageElement | null;
  settings: Settings | null;
  /** Running app semver, fetched at init; stamped into every canvas written. */
  appVersion: string;
  stateByFile: Map<string, SceneSnapshot>;
  clipboardMem: { dataUrl: string; payload?: string } | null;
  dragStart: { x: number; y: number } | null;
  preview: Konva.Node | null;
  suppressClick: boolean;
  openGeneration: number;
  saveQueue: Promise<void>;
  autoSaveTimer: ReturnType<typeof setTimeout> | null;
  selStart: { x: number; y: number } | null;
  selPreview: Konva.Node | null;
  /** Stage coords of the last canvas right-click (paste anchor for its menu). */
  canvasMenuAnchor: { x: number; y: number } | null;
  lastShape: 'rect' | 'ellipse';
}

export interface Hooks {
  serialize(): SceneSnapshot;
  serializeNodes(nodes: Konva.Node[]): Serialized[];
  restore(snapshot: SceneSnapshot, isStale?: () => boolean): Promise<void>;
  rebuild(s: Serialized, isStale?: () => boolean, preserveStage?: boolean): Promise<Konva.Node | null>;
  wire(node: Konva.Node): void;
  makeNode(kind: Kind, r: Rect): Konva.Node;
  startTextEdit(r: Rect): void;
  startDraw(p: { x: number; y: number }): void;
  updateDraw(p: { x: number; y: number }): void;
  finishDraw(end: { x: number; y: number }): void;
  unzoom(p: { x: number; y: number }): { x: number; y: number };
  zoom(p: { x: number; y: number }): { x: number; y: number };
  pointerPos(): { x: number; y: number };
  containerCoords(e: MouseEvent): { x: number; y: number };
  stageCoords(e: MouseEvent): { x: number; y: number };
  fitCanvas(): void;
  growCanvas(): void;
  liveBounds(): Rect | null;
  liveBoundsFor(nodes: Konva.Node[]): Rect | null;
  /** A node's rect in stage coords (arrows: true shaft+head bounds). */
  stageRect(n: Konva.Node): Rect;
  boundDrag(node: Konva.Node, pos: { x: number; y: number }): { x: number; y: number };
  ensureStageContains(p: { x: number; y: number }, shift: boolean): { x: number; y: number };
  coordSize(): { width: number; height: number };
  setStageSize(width: number, height: number): void;
  applyZoom(scale: number, x: number, y: number): void;
  fitZoom(): void;
  /** Fit the live screenshot (not the whole stage) into the viewport (Q79). */
  fitScreenshot(): void;
  actualSize(): void;
  captureView(): ViewState;
  restoreView(view: ViewState): void;
  centerInViewport(): void;
  exportDataUrl(crop?: Rect): string;
  pushUndo(): void;
  undo(): Promise<void>;
  redo(): Promise<void>;
  refreshUndoButtons(): void;
  setTool(t: Tool): void;
  scheduleAutoSave(): void;
  /** Debounced live refresh of the open file's flow thumbnail. */
  scheduleFlowThumb(): void;
  saveCurrent(): Promise<void>;
  saveAs(): Promise<void>;
  loadBaseImage(dataUrl: string, isStale?: () => boolean, refFile?: string): Promise<void>;
  openFile(file: string, viaBrowser?: boolean): Promise<void>;
  revertToOriginal(file: string): Promise<void>;
  restoreStashed(file: string): Promise<void>;
  deleteToScrap(file: string): Promise<void>;
  markActive(file: string): void;
  refreshFlow(): Promise<void>;
  showFlowMenu(file: string, x: number, y: number): Promise<void>;
  flowSelectedFiles(): string[];
  clearFlowSelection(): void;
  copyFlowSelection(mode?: 'canvas' | 'original'): Promise<void>;
  openFlowSelected(): Promise<void>;
  deleteFlowSelected(): Promise<void>;
  parsePayload(json: string, currentVersion: string): Serialized[] | null;
  appendItems(items: Serialized[], anchor: { x: number; y: number }): Promise<void>;
  copySelection(): void;
  pasteAtPointer(shiftKey: boolean): void;
  pasteAt(anchor: { x: number; y: number }, shiftKey: boolean): void;
  cutSelection(): void;
  duplicateSelection(): void;
  deleteSelection(): void;
  bringToFront(): void;
  sendToBack(): void;
  selectAll(): void;
  showCanvasMenu(target: Konva.Node | null, x: number, y: number): void;
}

export interface EditorContext {
  stage: Konva.Stage;
  layer: Konva.Layer;
  /** Second layer holding only the invisible center anchor (utility element). */
  anchorLayer: Konva.Layer;
  /** Invisible 1x1 node pinned to the stage center; the canvas grows around it. */
  center: Konva.Node;
  tr: Konva.Transformer;
  holder: HTMLDivElement;
  wrap: HTMLElement;
  flowEl: HTMLElement;
  state: EditorState;
  undoStack: UndoStack<SceneSnapshot>;
  hooks: Hooks;
}

export function createContext(): EditorContext {
  const holder = document.getElementById('stageHolder') as HTMLDivElement;
  const stage = new KonvaGlobal.Stage({ container: holder, width: 800, height: 600 });
  (window as unknown as { tinyshotStage?: Konva.Stage }).tinyshotStage = stage;
  const layer = new KonvaGlobal.Layer();
  stage.add(layer);
  const anchorLayer = new KonvaGlobal.Layer();
  stage.add(anchorLayer);
  const center = new KonvaGlobal.Rect({
    x: 400, y: 300, width: 1, height: 1,
    fill: 'rgba(0,0,0,0)', listening: false, draggable: false,
  });
  anchorLayer.add(center);
  const tr = new KonvaGlobal.Transformer({
    enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
    rotateEnabled: false,
  });
  layer.add(tr);
  return {
    stage, layer, anchorLayer, center, tr, holder,
    wrap: document.getElementById('canvasWrap') as HTMLElement,
    flowEl: document.getElementById('flow') as HTMLElement,
    state: {
      tool: 'select', currentFile: '', viaBrowser: false, baseImage: null, settings: null, appVersion: '0.1.0',
      stateByFile: new Map(), viewByFile: new Map(), clipboardMem: null,
      dragStart: null, preview: null, suppressClick: false, openGeneration: 0,
      saveQueue: Promise.resolve(), autoSaveTimer: null,
      selStart: null, selPreview: null, lastShape: 'rect', canvasMenuAnchor: null,
    },
    undoStack: new UndoStack<SceneSnapshot>(100),
    hooks: {} as Hooks,
  };
}

export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export function color(): string {
  return ($('color') as HTMLInputElement).value;
}
export function strokeWidth(): number {
  return Number(($('width') as HTMLInputElement).value);
}
export type { ImageRef };
