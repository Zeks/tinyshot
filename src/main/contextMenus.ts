import { BrowserWindow, Menu } from 'electron';

// Native OS context menus (Electron Menu.popup): drawn by Windows above
// the window, so they are never cut off by it and never need flipping or
// clamping — the OS positions them. Renderer DOM menus were cut off at
// the window edge (Q64).
export interface LastContextMenu { kind: 'flow' | 'browser' | 'canvas'; x: number; y: number; labels: string[] }
let lastContextMenuValue: LastContextMenu | null = null;
export function getLastContextMenu(): LastContextMenu | null { return lastContextMenuValue; }
let lastMenuItems: Electron.MenuItemConstructorOptions[] = [];
/** Click the last-popped native menu's item by label prefix (e2e only). */
export function activateMenuItem(label: string): void {
  lastMenuItems.find((i) => i.label?.startsWith(label))?.click?.({} as Electron.MenuItem, undefined as never, undefined as never);
}

export interface FlowMenuArgs { file: string; targets: string[]; x: number; y: number; hasStash: boolean }
export type FlowMenuAction = 'open' | 'copy-canvas' | 'copy-original' | 'flatten-copy' | 'restore' | 'revert' | 'delete';

export function showFlowContextMenu(win: BrowserWindow, args: FlowMenuArgs): void {
  const { targets } = args;
  const send = (action: FlowMenuAction): void => win.webContents.send('editor:flowMenuAction', { action, file: args.file, targets });
  const items: Electron.MenuItemConstructorOptions[] = [
    { label: 'Open', click: () => send('open') },
    { label: `Copy${targets.length > 1 ? ` (${targets.length})` : ''}  (Ctrl+C)`, click: () => send('copy-canvas') },
    { label: `Copy original${targets.length > 1 ? ` (${targets.length})` : ''}`, click: () => send('copy-original') },
    { label: `Flatten copy${targets.length > 1 ? ` (${targets.length})` : ''}`, click: () => send('flatten-copy') },
    ...(args.hasStash ? [{ label: 'Restore canvas', click: () => send('restore') }] : []),
    { label: 'Revert to original', click: () => send('revert') },
    { label: targets.length > 1 ? `Delete ${targets.length}…` : 'Delete…', click: () => send('delete') },
  ];
  lastContextMenuValue = { kind: 'flow', x: args.x, y: args.y, labels: items.map((i) => i.label ?? '') };
  lastMenuItems = items;
  Menu.buildFromTemplate(items).popup({ window: win, x: args.x, y: args.y });
}

export interface CanvasMenuArgs { x: number; y: number; count: number }
export type CanvasMenuAction = 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete' | 'bring-front' | 'send-back' | 'select-all' | 'undo' | 'redo' | 'fit' | 'actual-size';

export function showCanvasContextMenu(win: BrowserWindow, args: CanvasMenuArgs): void {
  const send = (action: CanvasMenuAction): void => win.webContents.send('editor:canvasMenuAction', { action, x: args.x, y: args.y });
  const sep: Electron.MenuItemConstructorOptions = { type: 'separator' };
  const items: Electron.MenuItemConstructorOptions[] = args.count > 0
    ? [
      { label: 'Cut  (Ctrl+X)', click: () => send('cut') },
      { label: `Copy${args.count > 1 ? ` (${args.count})` : ''}  (Ctrl+C)`, click: () => send('copy') },
      { label: 'Paste  (Ctrl+V)', click: () => send('paste') },
      { label: 'Duplicate', click: () => send('duplicate') },
      { label: 'Delete', click: () => send('delete') },
      sep,
      { label: 'Bring to Front', click: () => send('bring-front') },
      { label: 'Send to Back', click: () => send('send-back') },
      sep,
      { label: 'Undo  (Ctrl+Z)', click: () => send('undo') },
      { label: 'Redo  (Ctrl+Y)', click: () => send('redo') },
    ]
    : [
      { label: 'Paste  (Ctrl+V)', click: () => send('paste') },
      { label: 'Select All  (Ctrl+A)', click: () => send('select-all') },
      sep,
      { label: 'Undo  (Ctrl+Z)', click: () => send('undo') },
      { label: 'Redo  (Ctrl+Y)', click: () => send('redo') },
      sep,
      { label: 'Fit to Window  (Ctrl+0)', click: () => send('fit') },
      { label: 'Actual Size  (Ctrl+1)', click: () => send('actual-size') },
    ];
  lastContextMenuValue = { kind: 'canvas', x: args.x, y: args.y, labels: items.map((i) => i.label ?? '') };
  lastMenuItems = items;
  Menu.buildFromTemplate(items).popup({ window: win, x: args.x, y: args.y });
}

export interface BrowserMenuArgs { file: string; targets: string[]; x: number; y: number; deletePermanently: boolean }
export type BrowserMenuAction = 'open' | 'copy' | 'reveal' | 'copy-path' | 'delete';

export function showBrowserContextMenu(win: BrowserWindow, args: BrowserMenuArgs): void {
  const { targets } = args;
  const send = (action: BrowserMenuAction): void => win.webContents.send('browser:menuAction', { action, file: args.file, targets });
  const items: Electron.MenuItemConstructorOptions[] = [
    { label: 'Open', click: () => send('open') },
    { label: `Copy${targets.length > 1 ? ` (${targets.length})` : ''}  (Ctrl+C)`, click: () => send('copy') },
    { label: 'Reveal in Explorer', click: () => send('reveal') },
    { label: 'Copy path', click: () => send('copy-path') },
    {
      label: args.deletePermanently
        ? (targets.length > 1 ? `Delete permanently ${targets.length}…` : 'Delete permanently…')
        : (targets.length > 1 ? `Scrap ${targets.length}…` : 'Scrap…'),
      click: () => send('delete'),
    },
  ];
  lastContextMenuValue = { kind: 'browser', x: args.x, y: args.y, labels: items.map((i) => i.label ?? '') };
  lastMenuItems = items;
  Menu.buildFromTemplate(items).popup({ window: win, x: args.x, y: args.y });
}
