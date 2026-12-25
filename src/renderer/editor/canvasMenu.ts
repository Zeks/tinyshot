import type Konva from 'konva';
import { type EditorContext } from './context.js';
import { refOf } from './types.js';

export function initCanvasMenu(ctx: EditorContext): void {
  const { stage, layer, tr, state, hooks } = ctx;

  function cutSelection(): void {
    if (!tr.nodes().length) return;
    hooks.copySelection(); // reference payload, same as Ctrl+C (base demoted to 'paste' ref)
    deleteSelection();
  }

  function duplicateSelection(): void {
    const sel = tr.nodes();
    if (!sel.length) return;
    const items = hooks.serializeNodes(sel).map((s) => (
      s.kind === 'base' && state.currentFile
        ? { ...s, kind: 'paste' as const, ref: refOf(state.currentFile), src: undefined }
        : s
    ));
    const bounds = hooks.liveBoundsFor(sel);
    if (!bounds) return;
    hooks.pushUndo();
    void hooks.appendItems(items, { x: bounds.x + 20, y: bounds.y + 20 });
  }

  function deleteSelection(): void {
    const sel = tr.nodes();
    if (!sel.length) return;
    hooks.pushUndo();
    sel.forEach((n: Konva.Node) => n.destroy());
    tr.nodes([]);
    hooks.fitCanvas();
    hooks.scheduleAutoSave();
  }

  /** Reorder the selection within the layer, preserving its relative order. */
  function reorder(front: boolean): void {
    const sel = tr.nodes();
    if (!sel.length) return;
    hooks.pushUndo();
    const ordered = [...sel].sort((a, b) => layer.children.indexOf(a as Konva.Shape) - layer.children.indexOf(b as Konva.Shape));
    if (front) ordered.forEach((n) => n.moveToTop());
    else [...ordered].reverse().forEach((n) => n.moveToBottom());
    tr.moveToTop(); // the Transformer always stays topmost
    layer.batchDraw();
    hooks.scheduleAutoSave();
  }

  function selectAll(): void {
    tr.nodes(layer.children.filter((n) => n !== tr && (n as Konva.Node & { tinyshotKind?: string }).tinyshotKind) as Konva.Shape[]);
    layer.batchDraw();
  }

  function showCanvasMenu(target: Konva.Node | null, x: number, y: number): void {
    state.canvasMenuAnchor = hooks.pointerPos();
    if (!target) tr.nodes([]);
    void window.tinyshot.canvasMenu({ x, y, count: tr.nodes().length });
  }

  hooks.cutSelection = cutSelection;
  hooks.duplicateSelection = duplicateSelection;
  hooks.deleteSelection = deleteSelection;
  hooks.bringToFront = () => reorder(true);
  hooks.sendToBack = () => reorder(false);
  hooks.selectAll = selectAll;
  hooks.showCanvasMenu = showCanvasMenu;

  // Empty-canvas right-click: Konva fires 'contextmenu' on the stage only
  // when no listening shape is under the pointer (node hits bubble up
  // with e.target still the node, so they are skipped here).
  stage.on('contextmenu', (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.target !== stage) return;
    e.evt.preventDefault();
    showCanvasMenu(null, e.evt.clientX, e.evt.clientY);
  });

  window.tinyshot.onCanvasMenuAction(({ action }) => {
    if (action === 'cut') cutSelection();
    else if (action === 'copy') hooks.copySelection();
    else if (action === 'paste' && state.canvasMenuAnchor) hooks.pasteAt(state.canvasMenuAnchor, false);
    else if (action === 'duplicate') duplicateSelection();
    else if (action === 'delete') deleteSelection();
    else if (action === 'bring-front') reorder(true);
    else if (action === 'send-back') reorder(false);
    else if (action === 'select-all') selectAll();
    else if (action === 'undo') void hooks.undo();
    else if (action === 'redo') void hooks.redo();
    else if (action === 'fit') hooks.fitZoom();
    else if (action === 'actual-size') hooks.actualSize();
  });
}
