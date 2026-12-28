import type Konva from 'konva';
import { $, createContext } from './context.js';
import { initScene } from './scene.js';
import { initViewport } from './viewport.js';
import { initTools } from './tools.js';
import { initPersistence } from './persistence.js';
import { initClipboard } from './clipboard.js';
import { initCanvasMenu } from './canvasMenu.js';
import { initOpacity } from './opacity.js';

const ctx = createContext();
const { tr, state, hooks, layer } = ctx;

initScene(ctx);
initViewport(ctx);
initTools(ctx);
initPersistence(ctx);
initClipboard(ctx);
initCanvasMenu(ctx);
initOpacity(ctx); // after initPersistence: pushUndo/scheduleAutoSave are used lazily

// Colour swatch + stroke width readout.
const swatchBar = document.querySelector<HTMLElement>('.swatchBar');
($('color') as HTMLInputElement).addEventListener('input', (e) => { if (swatchBar) swatchBar.style.background = (e.target as HTMLInputElement).value; });
const widthInput = $('width') as HTMLInputElement;
const widthValue = $('widthValue') as HTMLOutputElement;
widthInput.addEventListener('input', () => { widthValue.textContent = `${widthInput.value}px`; });

$('saveBtn').addEventListener('click', () => void hooks.saveCurrent());
$('saveAsBtn').addEventListener('click', () => void hooks.saveAs());
$('browseBtn').addEventListener('click', () => void window.tinyshot.openBrowserWindow());
$('undoBtn').addEventListener('click', () => void hooks.undo());
$('redoBtn').addEventListener('click', () => void hooks.redo());
$('fitBtn').addEventListener('click', hooks.fitZoom);
$('zoom100Btn').addEventListener('click', hooks.actualSize);
hooks.refreshUndoButtons();

const flowSize = $<HTMLInputElement>('flowSize');
flowSize.addEventListener('input', () => {
  const size = Number(flowSize.value);
  if (state.settings) state.settings.flowThumbSize = size;
  ctx.flowEl.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    // Preserve each tile's true (Ctrl+C crop) aspect; natural dims are the
    // downscaled thumb's, whose ratio matches the full crop.
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 16 / 9;
    img.style.height = `${size}px`;
    img.style.width = `${Math.max(1, Math.round(size * ratio))}px`;
  });
});
// Persist on release (change), not on every input tick: saveSettings
// re-registers the hotkey, and the value must survive relaunch (Q69).
flowSize.addEventListener('change', () => {
  if (!state.settings) return;
  void window.tinyshot.saveSettings({ ...state.settings, flowThumbSize: Number(flowSize.value) })
    .then(({ settings: saved }) => { state.settings = saved; });
});

// Global editor keys: Delete, zoom, undo/redo, Ctrl+C/V/S.
// A flow selection takes precedence: Enter opens, Ctrl+C copies the
// thumbnails, Delete scraps them — the usual hotkeys, naturally.
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  // Ctrl+A drops any flow selection and selects every live canvas node.
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
    e.preventDefault();
    hooks.clearFlowSelection();
    tr.nodes(layer.children.filter((n) => n !== tr && (n as Konva.Node & { tinyshotKind?: string }).tinyshotKind) as Konva.Shape[]);
    return;
  }
  if (hooks.flowSelectedFiles().length) {
    if (e.key === 'Enter') { e.preventDefault(); void hooks.openFlowSelected(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC') { e.preventDefault(); void hooks.copyFlowSelection(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void hooks.deleteFlowSelected(); return; }
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    hooks.deleteSelection();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'Digit0') {
    e.preventDefault();
    hooks.fitZoom();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'Digit1') {
    e.preventDefault();
    hooks.actualSize();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
    e.preventDefault();
    void hooks.undo();
  } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' && e.shiftKey || e.code === 'KeyY')) {
    e.preventDefault();
    void hooks.redo();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyX') {
    hooks.cutSelection();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC') {
    hooks.copySelection();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
    e.preventDefault();
    hooks.duplicateSelection();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV') {
    e.preventDefault();
    hooks.pasteAtPointer(e.shiftKey);
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS' && e.shiftKey) {
    e.preventDefault();
    void hooks.saveAs();
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
    e.preventDefault();
    void hooks.saveCurrent();
  }
});

// Flush handshake: main asks on 'close', we await the queued save, then ack.
window.tinyshot.onFlush(async () => {
  if (state.autoSaveTimer) { clearTimeout(state.autoSaveTimer); state.autoSaveTimer = null; }
  try { await hooks.saveCurrent(); } catch { /* ack regardless: a stuck flush must not block close */ }
  window.tinyshot.flushDone();
});
window.addEventListener('beforeunload', () => void hooks.saveCurrent());

window.tinyshot.onEditorInit(async (args) => {
  state.appVersion = await window.tinyshot.appVersion().catch(() => '0.1.0');
  state.settings = await window.tinyshot.getSettings();
  flowSize.value = String(state.settings.flowThumbSize);
  await hooks.openFile(args.file, args.viaBrowser);
  await hooks.refreshFlow();
  // A fresh capture enters fullscreen with the screenshot fitted as large
  // as possible, fully visible (Q79). Otherwise openFile centred before
  // the flow strip was laid out, which shrank the wrap and drifted the
  // centre; re-centre a first open now that it has settled (a remembered
  // view, if any, already won in openFile).
  if (args.freshCapture) hooks.fitScreenshot();
  else if (state.currentFile && !state.viewByFile.has(state.currentFile)) hooks.centerInViewport();
});

