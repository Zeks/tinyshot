import type Konva from 'konva';
import { KonvaGlobal, type EditorContext } from './context.js';
import { loadImage, refOf, tag, type Serialized } from './types.js';

const PAYLOAD_KINDS: ReadonlySet<string> = new Set(['base', 'paste', 'rect', 'ellipse', 'arrow', 'text', 'blur', 'erase']);

/** Validate a clipboard chunk payload (untrusted: any app can paste a PNG). */
export function parsePayload(json: string): Serialized[] | null {
  try {
    const parsed = JSON.parse(json) as { v?: number; items?: Serialized[] };
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.items) || parsed.items.length > 10000) return null;
    for (const s of parsed.items) {
      if (!s || !PAYLOAD_KINDS.has(s.kind)) return null;
      for (const k of ['x', 'y', 'width', 'height', 'scaleX', 'scaleY'] as const) {
        if (typeof s[k] !== 'number' || !Number.isFinite(s[k])) return null;
      }
      if (s.width < 1 || s.width > 100000 || s.height < 1 || s.height > 100000 || !s.scaleX || !s.scaleY) return null;
      if (s.src !== undefined && !/^data:image\/png;base64,/.test(s.src)) return null;
      if (s.ref !== undefined && (!/^[\w-]+$/.test(s.ref.stem ?? '') || !(s.ref.dateFolder === '' || /^\d{8}$/.test(s.ref.dateFolder ?? '')))) return null;
    }
    return parsed.items;
  } catch {
    return null;
  }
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
    const payload = state.currentFile
      ? JSON.stringify({
          v: 1,
          uuid: crypto.randomUUID(),
          savedAt: new Date().toISOString(),
          // The base becomes a reference to the pristine original, demoted to
          // 'paste' so it never overwrites baseImage on the target canvas.
          items: items.map((s) => (s.kind === 'base' ? { ...s, kind: 'paste' as const, ref: refOf(state.currentFile), src: undefined } : s)),
        })
      : undefined;
    const dataUrl = hooks.exportDataUrl();
    state.clipboardMem = { dataUrl, payload };
    void window.tinyshot.copyImage({ dataUrl, payload });
  }

  function pasteAtPointer(shiftKey: boolean): void {
    const p = hooks.pointerPos();
    const forcePixels = shiftKey; // Ctrl+Shift+V ignores the chunk
    void window.tinyshot.readClipboard().then((system) => {
      const clip = system.dataUrl || system.payload ? system : state.clipboardMem;
      if (!clip) return;
      if (clip.payload && !forcePixels) {
        const items = hooks.parsePayload(clip.payload);
        if (items?.length) {
          hooks.pushUndo();
          void appendItems(items, p);
          return;
        }
      }
      if (!clip.dataUrl) return;
      hooks.pushUndo();
      void loadImage(clip.dataUrl).then((img) => {
        const offCanvas = p.x < 0 || p.y < 0 || p.x > stage.width() || p.y > stage.height();
        const node = new KonvaGlobal.Image({
          image: img,
          x: offCanvas ? Math.max(0, (stage.width() - img.naturalWidth) / 2) : p.x,
          y: offCanvas ? Math.max(0, (stage.height() - img.naturalHeight) / 2) : p.y,
          width: img.naturalWidth, height: img.naturalHeight, draggable: true,
        });
        tag(node, 'paste');
        hooks.wire(node);
        layer.add(node as Konva.Shape);
        tr.moveToTop();
        tr.nodes([node]);
        hooks.fitCanvas();
        hooks.scheduleAutoSave();
      });
    });
  }

  hooks.parsePayload = parsePayload;
  hooks.appendItems = appendItems;
  hooks.copySelection = copySelection;
  hooks.pasteAtPointer = pasteAtPointer;
}

