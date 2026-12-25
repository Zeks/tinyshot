import type Konva from 'konva';
import { KonvaGlobal, type EditorContext } from './context.js';
import { encodeCanvas, parseCanvas } from './canvasFormat.js';
import { loadImage, refOf, tag, type Serialized } from './types.js';

/** Validate a clipboard chunk payload (untrusted: any app can paste a PNG).
 *  Breaking-Major payloads fall back to pixels (parsePayload -> null). */
export function parsePayload(json: string, currentVersion: string): Serialized[] | null {
  const parsed = parseCanvas(json, currentVersion);
  if (parsed.status !== 'ok' || !parsed.items.length || parsed.items.length > 10000) return null;
  return parsed.items;
}

export function initClipboard(ctx: EditorContext): void {
  const { stage, layer, tr, state, hooks } = ctx;

  /** Append instruction items at the pointer (bbox top-left), keeping z-order. */
  async function appendItems(items: Serialized[], anchor: { x: number; y: number }): Promise<void> {
    const gen = state.openGeneration;
    const isStale = (): boolean => gen !== state.openGeneration;
    const dx = anchor.x - Math.min(...items.map((i) => i.x));
    const dy = anchor.y - Math.min(...items.map((i) => i.y));
    const added: Konva.Node[] = [];
    for (const s of items) {
      if (isStale()) return;
      const node = await hooks.rebuild({ ...s, x: s.x + dx, y: s.y + dy }, isStale);
      if (node) added.push(node);
      if (isStale()) return;
    }
    if (added.length) tr.nodes(added as Konva.Shape[]);
    hooks.fitCanvas();
    hooks.scheduleAutoSave();
  }

  function copySelection(): void {
    // Two payloads: flattened pixels for external apps, and a draw-instruction
    // snapshot (embedded in the PNG as a chunk) for TinyShot pastes. A
    // selection copies just those nodes; otherwise the whole canvas.
    const selected = tr.nodes();
    const items = hooks.serializeNodes(selected.length ? selected : layer.children.filter((n) => n !== tr));
    // The base becomes a reference to the pristine original, demoted to
    // 'paste' so it never overwrites baseImage on the target canvas.
    const payload = state.currentFile
      ? encodeCanvas(items.map((s) => (s.kind === 'base' ? { ...s, kind: 'paste' as const, ref: refOf(state.currentFile), src: undefined } : s)), state.appVersion, { uuid: crypto.randomUUID() })
      : undefined;
    // Ctrl+C crops to the bounding box of the live elements (selection, else
    // all) — the invisible center anchor is excluded.
    const crop = selected.length ? hooks.liveBoundsFor(selected) : hooks.liveBounds();
    const dataUrl = hooks.exportDataUrl(crop ?? undefined);
    state.clipboardMem = { dataUrl, payload };
    void window.tinyshot.copyImage({ dataUrl, payload });
  }

  function pasteAtPointer(shiftKey: boolean): void {
    pasteAt(hooks.pointerPos(), shiftKey);
  }

  function pasteAt(p: { x: number; y: number }, shiftKey: boolean): void {
    const forcePixels = shiftKey; // Ctrl+Shift+V ignores the chunk
    void window.tinyshot.readClipboard().then((system) => {
      const clip = system.dataUrl || system.payload ? system : state.clipboardMem;
      if (!clip) return;
      if (clip.payload && !forcePixels) {
        const items = hooks.parsePayload(clip.payload, state.appVersion);
        if (items?.length) {
          hooks.pushUndo();
          void appendItems(items, p);
          return;
        }
      }
      if (!clip.dataUrl) return;
      // No usable TinyShot meta (external app / breaking / Shift): persist
      // the pixels as a chunk-tagged upload and rebuild a 'paste' by ref,
      // so the scene never embeds a base64 blob. Inline src is the fallback.
      const pastePixels = (): void => {
        hooks.pushUndo();
        void loadImage(clip.dataUrl!).then((img) => {
          const cs = hooks.coordSize();
          const offCanvas = p.x < 0 || p.y < 0 || p.x > cs.width || p.y > cs.height;
          const node = new KonvaGlobal.Image({
            image: img,
            x: offCanvas ? Math.max(0, (cs.width - img.naturalWidth) / 2) : p.x,
            y: offCanvas ? Math.max(0, (cs.height - img.naturalHeight) / 2) : p.y,
            width: img.naturalWidth, height: img.naturalHeight, draggable: true,
          });
          tag(node, 'paste');
          hooks.wire(node);
          layer.add(node as Konva.Shape);
          node.draggable(state.tool === 'select'); // as in rebuild(): born draggable:true
          tr.moveToTop();
          tr.nodes([node]);
          hooks.fitCanvas();
          hooks.scheduleAutoSave();
        });
      };
      void window.tinyshot.saveUpload(clip.dataUrl)
        .then((upload) => {
          if (!upload) { pastePixels(); return; }
          hooks.pushUndo();
          void appendItems([{ kind: 'paste', x: 0, y: 0, width: upload.width, height: upload.height, scaleX: 1, scaleY: 1, ref: upload.ref }], p);
        })
        .catch(() => pastePixels());
    });
  }

  hooks.parsePayload = parsePayload;
  hooks.appendItems = appendItems;
  hooks.copySelection = copySelection;
  hooks.pasteAtPointer = pasteAtPointer;
  hooks.pasteAt = pasteAt;
}

