import type Konva from 'konva';
import { centeredPosition, initialStageSize } from '../shared/geometry.js';
import { $, KonvaGlobal, type EditorContext } from './context.js';
import { encodeCanvas, parseCanvas } from './canvasFormat.js';
import { loadImage, refOf, setRef, tag } from './types.js';

export function initPersistence(ctx: EditorContext): void {
  const { stage, layer, center, tr, state, undoStack, hooks, flowEl } = ctx;

  // The flow is a single horizontal row (overflow-x: auto), so a vertical
  // wheel has no vertical overflow to consume and does nothing natively.
  // Map deltaY (plus any deltaX, so trackpad diagonals keep working) onto
  // scrollLeft; deltaMode 1 is lines, 2 is pages.
  flowEl.addEventListener('wheel', (e) => {
    if (e.deltaY === 0) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? flowEl.clientWidth : 1;
    flowEl.scrollLeft += (e.deltaX + e.deltaY) * unit;
  }, { passive: false });

  function pushUndo(): void {
    undoStack.push(hooks.serialize());
    refreshUndoButtons();
  }
  async function undo(): Promise<void> {
    const prev = undoStack.undo(hooks.serialize());
    if (prev) { await hooks.restore(prev); refreshUndoButtons(); hooks.scheduleAutoSave(); }
  }
  async function redo(): Promise<void> {
    const next = undoStack.redo(hooks.serialize());
    if (next) { await hooks.restore(next); refreshUndoButtons(); hooks.scheduleAutoSave(); }
  }
  function refreshUndoButtons(): void {
    const u = document.getElementById('undoBtn') as HTMLButtonElement | null;
    const r = document.getElementById('redoBtn') as HTMLButtonElement | null;
    if (u) u.disabled = !undoStack.canUndo;
    if (r) r.disabled = !undoStack.canRedo;
  }

  function scheduleAutoSave(): void {
    // First edit (not first save): a browser-arrived file joins the flow at
    // the front right now; the 500ms debounce below is just its autosave.
    if (state.viaBrowser && state.currentFile) void promoteFlowFront(state.currentFile);
    scheduleFlowThumb();
    if (state.autoSaveTimer) clearTimeout(state.autoSaveTimer);
    state.autoSaveTimer = setTimeout(() => void hooks.saveCurrent(), 500);
  }

  // Flow thumbnails are a scaled-down Ctrl+C crop of the *live* canvas
  // (exportDataUrl(liveBounds()), the deselected union — the same rect
  // saveCurrent writes), not the on-disk _canvas.png, so they track user
  // actions before the 500ms autosave lands. Debounced: exportDataUrl
  // re-renders the whole stage.
  let flowThumbTimer: ReturnType<typeof setTimeout> | null = null;
  let flowThumbSeq = 0;
  function sizeFlowImg(img: HTMLImageElement): void {
    const height = state.settings?.flowThumbSize ?? 120;
    const w = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 16 / 9;
    img.style.height = `${height}px`;
    img.style.width = `${Math.max(1, Math.round(height * w))}px`;
  }
  function scheduleFlowThumb(): void {
    const file = state.currentFile;
    if (!file) return;
    if (flowThumbTimer) clearTimeout(flowThumbTimer);
    flowThumbTimer = setTimeout(() => { flowThumbTimer = null; void updateFlowThumb(file); }, 120);
  }
  async function updateFlowThumb(file: string): Promise<void> {
    if (file !== state.currentFile) return;
    const img = flowEl.querySelector<HTMLImageElement>(`img[title="${CSS.escape(file)}"]`);
    if (!img) return;
    const crop = hooks.liveBounds();
    if (!crop) return;
    const dataUrl = hooks.exportDataUrl(crop);
    const seq = ++flowThumbSeq;
    const src = await new Promise<{ src: string; width: number; height: number } | null>((resolve) => {
      const probe = new Image();
      probe.onload = () => {
        const height = state.settings?.flowThumbSize ?? 120;
        const width = Math.max(1, Math.round(height * probe.naturalWidth / probe.naturalHeight));
        const c = document.createElement('canvas');
        c.width = width; c.height = height;
        c.getContext('2d')!.drawImage(probe, 0, 0, width, height);
        resolve({ src: c.toDataURL('image/png'), width, height });
      };
      probe.onerror = () => resolve(null);
      probe.src = dataUrl;
    });
    // A newer action (or a file switch) superseded this export: keep its thumb.
    if (!src || seq !== flowThumbSeq || file !== state.currentFile) return;
    if (img.title !== file) return;
    img.src = src.src;
    sizeFlowImg(img);
  }

  /** Saves run through a queue so overlapping triggers (auto-save, Ctrl+S, flush) never interleave. */
  function saveCurrent(): Promise<void> {
    if (!state.currentFile) return Promise.resolve();
    const file = state.currentFile;
    // Snapshot synchronously, at call time: the layer may show another file by
    // the time the queued write runs.
    const dataUrl = hooks.exportDataUrl(hooks.liveBounds() ?? undefined);
    const snapshot = hooks.serialize();
    state.stateByFile.set(file, snapshot);
    const run = state.saveQueue.then(async () => {
      // The base must stay the pristine original: after a save, loadBase() returns
      // the flattened _canvas.png, and restoring that as base would duplicate
      // every annotation on top of itself.
      const base = snapshot.items.find((i) => i.kind === 'base');
      if (base && !base.ref) base.src = await window.tinyshot.readOriginal(file);
      await window.tinyshot.saveEditor({ file, dataUrl, scene: encodeCanvas(snapshot.items, state.appVersion, { stage: { width: snapshot.stageWidth, height: snapshot.stageHeight } }) });
    });
    state.saveQueue = run.catch(() => {}); // a failed save must not jam the queue
    return run;
  }

  async function saveAs(): Promise<void> {
    if (!state.currentFile) return;
    await window.tinyshot.saveAs({ file: state.currentFile, dataUrl: hooks.exportDataUrl(hooks.liveBounds() ?? undefined) });
  }

  async function loadBaseImage(dataUrl: string, isStale: () => boolean = () => false, refFile?: string): Promise<void> {
    layer.children.filter((n: Konva.Node) => n !== tr).forEach((n: Konva.Node) => n.destroy());
    tr.nodes([]);
    const img = await loadImage(dataUrl);
    if (isStale()) return;
    state.baseImage = img;
    // The screenshot is just another element: draw it centered on the
    // invisible anchor in a stage 1.5x its size (clamped 1500–6000), so
    // dragging it left/up grows the canvas exactly like dragging a rectangle.
    const size = initialStageSize(img.naturalWidth, img.naturalHeight);
    hooks.applyZoom(1, 0, 0);
    hooks.setStageSize(size.width, size.height);
    center.position({ x: size.width / 2, y: size.height / 2 });
    const at = centeredPosition(size.width, size.height, img.naturalWidth, img.naturalHeight);
    const node = new KonvaGlobal.Image({ image: state.baseImage, x: at.x, y: at.y, width: state.baseImage.naturalWidth, height: state.baseImage.naturalHeight, draggable: true });
    tag(node, 'base');
    // Only a pristine original gets a ref; a flattened _canvas load must stay
    // an embedded src or its baked-in annotations would vanish on re-save.
    if (refFile) setRef(node, refOf(refFile));
    hooks.wire(node);
    layer.add(node as Konva.Shape);
    tr.moveToTop();
    hooks.fitCanvas();
    hooks.centerInViewport();
    scheduleFlowThumb();
  }

  function markActive(file: string): void {
    flowEl.querySelectorAll<HTMLImageElement>('img').forEach((img) => img.classList.toggle('active', img.title === file));
  }

  /** On open: a remembered view wins; a first open centres in the viewport
   *  (loadBaseImage already centred the fresh-load paths). */
  function applyOpenView(file: string): void {
    const view = state.viewByFile.get(file);
    if (view) hooks.restoreView(view);
    else hooks.centerInViewport();
  }

  async function openFile(file: string, viaBrowser = false): Promise<void> {
    // Opening is not selecting: a leftover flow selection would hijack
    // Ctrl+C (and Delete/Enter) into flow operations on the opened file.
    clearFlowSelection();
    state.viaBrowser = viaBrowser;
    const gen = ++state.openGeneration;
    const isStale = (): boolean => gen !== state.openGeneration;
    undoStack.clear();
    refreshUndoButtons();
    if (state.currentFile) {
      state.stateByFile.set(state.currentFile, hooks.serialize());
      state.viewByFile.set(state.currentFile, hooks.captureView());
    }
    state.currentFile = file;
    document.title = `TinyShot Editor — ${file.split(/[\\/]/).pop() ?? file}`;
    markActive(file);
    const notice = $('incompatibleNotice');
    notice.hidden = true;
    const saved = state.stateByFile.get(file);
    if (saved) {
      await hooks.restore(saved, isStale);
      if (!isStale()) applyOpenView(file);
      return;
    }
    // Durable scene first: rebuilds separate, interactable nodes on relaunch.
    const scene = await window.tinyshot.readScene(file);
    if (isStale()) return;
    if (scene) {
      const parsed = parseCanvas(scene, state.appVersion);
      if (parsed.status === 'breaking' && parsed.writtenVersion) {
        // Truly breaking (different Major): preserve the old canvas instance
        // suffixed by its version, and open the pristine original instead.
        await window.tinyshot.preserveIncompatible({ file, writtenVersion: parsed.writtenVersion });
        if (isStale()) return;
        notice.textContent = `Canvas written by TinyShot ${parsed.writtenVersion} is not compatible with ${state.appVersion}. The original screenshot was opened; the old canvas was preserved as *_canvas.${parsed.writtenVersion}.json / .png.`;
        notice.hidden = false;
        await loadBaseImage(await window.tinyshot.readOriginal(file), isStale, file);
        if (!isStale()) applyOpenView(file);
        return;
      }
      if (parsed.status === 'ok' && parsed.items.length) {
        state.stateByFile.set(file, { items: parsed.items, stageWidth: parsed.stageWidth ?? 0, stageHeight: parsed.stageHeight ?? 0 });
        await hooks.restore(state.stateByFile.get(file)!, isStale);
        if (!isStale()) applyOpenView(file);
        return;
      }
      // corrupt / empty: fall through to the flattened canvas
    }
    if (isStale()) return;
    // Edited canvas if one exists, else the pristine original (ref-able).
    await loadBaseImage(await window.tinyshot.loadBase(file), isStale, (await window.tinyshot.hasCanvas(file)) ? undefined : file);
    if (!isStale()) applyOpenView(file);
  }

  /** Stash the current canvas, drop the canvas file, and show the original. */
  async function revertToOriginal(file: string): Promise<void> {
    if (file !== state.currentFile) await openFile(file);
    const snap = hooks.serialize();
    await window.tinyshot.stashCanvas({ file, json: encodeCanvas(snap.items, state.appVersion, { stage: { width: snap.stageWidth, height: snap.stageHeight } }) });
    await window.tinyshot.deleteCanvas(file);
    state.stateByFile.delete(file);
    await loadBaseImage(await window.tinyshot.readOriginal(file), () => false, file);
    undoStack.clear();
    refreshUndoButtons();
    await refreshFlow();
  }

  /** Bring back a stashed canvas (until relaunch), replacing the current view. */
  async function restoreStashed(file: string): Promise<void> {
    const json = await window.tinyshot.readStash(file);
    if (!json) return;
    if (file !== state.currentFile) await openFile(file);
    const parsed = parseCanvas(json, state.appVersion);
    if (parsed.status !== 'ok') { await window.tinyshot.clearStash(file); return; }
    const snapshot = { items: parsed.items, stageWidth: parsed.stageWidth ?? 0, stageHeight: parsed.stageHeight ?? 0 };
    state.stateByFile.set(file, snapshot);
    await hooks.restore(snapshot);
    undoStack.clear();
    refreshUndoButtons();
    await window.tinyshot.clearStash(file);
    await refreshFlow();
  }

  /** Move the screenshot and its canvas to scrap/; if it was open, show the next one. */
  async function deleteToScrap(file: string): Promise<void> {
    await window.tinyshot.scrap(file);
    state.stateByFile.delete(file);
    state.viewByFile.delete(file);
    if (file === state.currentFile) {
      const remaining = await window.tinyshot.listRecent(100);
      if (remaining.length) await openFile(remaining[0]);
      else { layer.removeChildren(); tr.nodes([]); hooks.fitCanvas(); }
    }
    await refreshFlow();
  }

  // Flow selection (click / Ctrl+click / Shift+click), distinct from the
  // green `active` mark on the currently open file.
  let flowFiles: string[] = [];
  const flowSelected = new Set<string>();
  let flowAnchor: string | null = null;

  function flowSelectedFiles(): string[] {
    return flowFiles.filter((f) => flowSelected.has(f));
  }
  function paintFlowSelection(): void {
    flowEl.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      img.classList.toggle('selected', flowSelected.has(img.title));
    });
  }
  function selectFlow(file: string, e: MouseEvent): void {
    if (e.shiftKey && flowAnchor && flowFiles.includes(flowAnchor)) {
      const a = flowFiles.indexOf(flowAnchor);
      const b = flowFiles.indexOf(file);
      flowSelected.clear();
      flowFiles.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((f) => flowSelected.add(f));
    } else if (e.ctrlKey || e.metaKey) {
      if (flowSelected.has(file)) flowSelected.delete(file); else flowSelected.add(file);
      flowAnchor = file;
    } else {
      flowSelected.clear();
      flowSelected.add(file);
      flowAnchor = file;
    }
    paintFlowSelection();
  }
  function clearFlowSelection(): void {
    flowSelected.clear();
    flowAnchor = null;
    paintFlowSelection();
  }
  async function copyFlowSelection(mode: 'canvas' | 'original' = 'canvas'): Promise<void> {
    const files = flowSelectedFiles();
    if (!files.length) return;
    // Main copies from disk (_canvas.png + scene), so flush the live canvas
    // first or an unsaved current file would still copy its stale canvas.
    if (mode === 'canvas' && files.includes(state.currentFile)) await hooks.saveCurrent();
    await window.tinyshot.copyFiles(files, mode);
  }
  async function openFlowSelected(): Promise<void> {
    const first = flowSelectedFiles()[0];
    if (first) await openFile(first);
  }
  async function deleteFlowSelected(): Promise<void> {
    for (const file of flowSelectedFiles()) await deleteToScrap(file);
    flowSelected.clear();
    flowAnchor = null;
    paintFlowSelection();
  }

  let flowMenu: HTMLDivElement | null = null;
  function closeFlowMenu(): void {
    flowMenu?.remove();
    flowMenu = null;
  }
  async function showFlowMenu(file: string, x: number, y: number): Promise<void> {
    closeFlowMenu();
    const targets = flowSelected.has(file) ? flowSelectedFiles() : [file];
    const menu = document.createElement('div');
    menu.className = 'flowMenu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const add = (label: string, fn: () => Promise<void>, danger = false): void => {
      const b = document.createElement('button');
      b.textContent = label;
      if (danger) b.className = 'danger';
      b.addEventListener('click', () => { closeFlowMenu(); void fn(); });
      menu.appendChild(b);
    };
    add('Open', () => openFile(targets[0]));
    add(`Copy${targets.length > 1 ? ` (${targets.length})` : ''}  (Ctrl+C)`, async () => { await copyFlowSelection('canvas'); });
    add(`Copy original${targets.length > 1 ? ` (${targets.length})` : ''}`, async () => { await copyFlowSelection('original'); });
    if (await window.tinyshot.hasStash(file)) add('Restore canvas', () => restoreStashed(file));
    add('Revert to original', () => revertToOriginal(file));
    add(targets.length > 1 ? `Delete ${targets.length}…` : 'Delete…', async () => {
      flowSelected.clear();
      targets.forEach((f) => flowSelected.add(f));
      await deleteFlowSelected();
    }, true);
    document.body.appendChild(menu);
    flowMenu = menu;
  }
  document.addEventListener('click', closeFlowMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFlowMenu(); });

  async function makeFlowImg(file: string): Promise<HTMLImageElement> {
    const img = document.createElement('img');
    img.title = file;
    // Size to the loaded image's true aspect (a _canvas.png is a Ctrl+C
    // crop, not 16:9); updateFlowThumb refines the open file's tile live.
    img.addEventListener('load', () => sizeFlowImg(img));
    sizeFlowImg(img);
    img.src = await window.tinyshot.loadBase(file);
    img.classList.toggle('active', file === state.currentFile);
    img.addEventListener('click', (e) => {
      selectFlow(file, e);
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) void openFile(file);
    });
    img.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!flowSelected.has(file)) selectFlow(file, e);
      void showFlowMenu(file, e.clientX, e.clientY);
    });
    return img;
  }

  /** Move the just-edited browser file to the front of the flow, live. */
  async function promoteFlowFront(file: string): Promise<void> {
    const idx = flowFiles.indexOf(file);
    if (idx === 0) return;
    if (idx > 0) {
      flowFiles.splice(idx, 1);
      flowFiles.unshift(file);
      const img = flowEl.querySelector<HTMLImageElement>(`img[title="${CSS.escape(file)}"]`);
      if (img) flowEl.prepend(img);
      return;
    }
    // Not in the flow yet (older than the top 100): install it at the front.
    // The canvas mtime written by the pending autosave keeps it there on
    // the next refreshFlow / relaunch.
    flowFiles.unshift(file);
    flowEl.prepend(await makeFlowImg(file));
    scheduleFlowThumb();
  }

  async function refreshFlow(): Promise<void> {
    flowFiles = await window.tinyshot.listRecent(100);
    flowSelected.clear();
    flowAnchor = null;
    flowEl.innerHTML = '';
    for (const file of flowFiles) flowEl.appendChild(await makeFlowImg(file));
    // Disk thumbs are stale for the open file until its next save; go live.
    scheduleFlowThumb();
  }

  hooks.pushUndo = pushUndo;
  hooks.undo = undo;
  hooks.redo = redo;
  hooks.refreshUndoButtons = refreshUndoButtons;
  hooks.scheduleAutoSave = scheduleAutoSave;
  hooks.scheduleFlowThumb = scheduleFlowThumb;
  hooks.saveCurrent = saveCurrent;
  hooks.saveAs = saveAs;
  hooks.loadBaseImage = loadBaseImage;
  hooks.openFile = openFile;
  hooks.revertToOriginal = revertToOriginal;
  hooks.restoreStashed = restoreStashed;
  hooks.deleteToScrap = deleteToScrap;
  hooks.markActive = markActive;
  hooks.refreshFlow = refreshFlow;
  hooks.showFlowMenu = showFlowMenu;
  hooks.flowSelectedFiles = flowSelectedFiles;
  hooks.clearFlowSelection = clearFlowSelection;
  hooks.copyFlowSelection = copyFlowSelection;
  hooks.openFlowSelected = openFlowSelected;
  hooks.deleteFlowSelected = deleteFlowSelected;
}

