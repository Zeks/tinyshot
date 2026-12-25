import type Konva from 'konva';
import { initialStageSize, type Rect } from '../shared/geometry.js';
import { KonvaGlobal, type EditorContext } from './context.js';
import { getRef, kindOf, loadImage, setRef, tag, type Kind, type SceneSnapshot, type Serialized } from './types.js';

export function checkerboard(): string {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = '#ccc';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(8, 8, 8, 8);
  return c.toDataURL();
}

/** Gaussian-blurred copy of the base image under `region` (canvas filter: blur). */
export function gaussianPatch(ctx: EditorContext, region: Rect, radius = 8): string {
  const base = ctx.layer.children.find((n) => kindOf(n) === 'base');
  const baseImage = ctx.state.baseImage;
  if (!base || !baseImage) return '';
  const br = base.getClientRect({ relativeTo: ctx.stage });
  const sx = baseImage.naturalWidth / br.width;
  const sy = baseImage.naturalHeight / br.height;
  // Sample with a bleed margin so the blur has real pixels to average at the edges.
  const pad = radius * 2;
  const sample = document.createElement('canvas');
  sample.width = Math.max(1, Math.round((region.width + pad * 2) * sx));
  sample.height = Math.max(1, Math.round((region.height + pad * 2) * sy));
  const sctx = sample.getContext('2d')!;
  sctx.drawImage(baseImage, (region.x - pad - br.x) * sx, (region.y - pad - br.y) * sy, sample.width, sample.height, 0, 0, sample.width, sample.height);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(region.width));
  out.height = Math.max(1, Math.round(region.height));
  const octx = out.getContext('2d')!;
  octx.filter = `blur(${radius}px)`;
  octx.drawImage(sample, -pad, -pad, out.width + pad * 2, out.height + pad * 2);
  octx.filter = 'none';
  return out.toDataURL();
}

export function initScene(ctx: EditorContext): void {
  const { stage, layer, center, tr, state, hooks } = ctx;

  function serializeNodes(nodes: Konva.Node[]): Serialized[] {
    return nodes.map((n) => {
      // Arrows: Konva's rect misses the head in X, and a vertical arrow's
      // width would serialize as 0 (stroke only) and be dropped on reload.
      const r = hooks.stageRect(n);
      // Ellipse x/y are its centre, but rebuild expects the top-left; and
      // client-rect sizes already include the node scale (reapplied by
      // rebuild) and the stroke (half a strokeWidth on every side).
      const isEllipse = kindOf(n) === 'ellipse';
      const strokeW = n instanceof KonvaGlobal.Shape && n.stroke() ? (n.strokeWidth() ?? 0) : 0;
      const base: Serialized = {
        kind: kindOf(n),
        x: isEllipse ? r.x + strokeW * (n.scaleX() || 1) / 2 : n.x(),
        y: isEllipse ? r.y + strokeW * (n.scaleY() || 1) / 2 : n.y(),
        width: r.width / (n.scaleX() || 1) - strokeW,
        height: r.height / (n.scaleY() || 1) - strokeW,
        scaleX: n.scaleX(), scaleY: n.scaleY(),
      };
      if (n.opacity() !== 1) base.opacity = n.opacity();
      const ref = getRef(n);
      if (ref) base.ref = ref;
      else if (n instanceof KonvaGlobal.Image && (n.attrs.image as HTMLImageElement).src) base.src = (n.attrs.image as HTMLImageElement).src;
      if (n instanceof KonvaGlobal.Text) { base.text = n.text(); base.fontSize = n.fontSize(); base.fill = n.fill() as string; }
      if (n instanceof KonvaGlobal.Shape) {
        base.stroke = n.stroke() as string | undefined;
        base.strokeWidth = n.strokeWidth() as number | undefined;
        base.fill = n.fill() as string | undefined;
      }
      if (n instanceof KonvaGlobal.Arrow) base.points = n.points();
      if (kindOf(n) === 'blur') base.blurRadius = 8;
      return base;
    });
  }

  async function rebuild(s: Serialized, isStale: () => boolean = () => false, preserveStage = false): Promise<Konva.Node | null> {
    let node: Konva.Node | null = null;
    if ((s.kind === 'base' || s.kind === 'paste') && s.ref) {
      // Reference: screenshots first, then the scrapheap; missing everywhere
      // becomes a "Reference not found" placeholder that keeps the ref.
      const dataUrl = await window.tinyshot.resolveRef(s.ref);
      if (isStale()) return null;
      if (!dataUrl) {
        node = new KonvaGlobal.Text({ x: s.x, y: s.y, width: s.width, text: 'Reference not found', fontSize: 16, fill: '#c0392b', draggable: true });
      } else {
        const img = await loadImage(dataUrl);
        if (isStale()) return null;
        if (s.kind === 'base') state.baseImage = img;
        node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
      }
      setRef(node, s.ref);
    } else if ((s.kind === 'base' || s.kind === 'paste') && s.src) {
      const img = await loadImage(s.src);
      if (isStale()) return null; // don't add a node to a layer a newer open cleared
      if (s.kind === 'base') state.baseImage = img;
      node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
    } else if (s.kind === 'rect') {
      node = new KonvaGlobal.Rect({ x: s.x, y: s.y, width: s.width, height: s.height, stroke: s.stroke, strokeWidth: s.strokeWidth, draggable: true });
    } else if (s.kind === 'ellipse') {
      node = new KonvaGlobal.Ellipse({ x: s.x + s.width / 2, y: s.y + s.height / 2, radiusX: s.width / 2, radiusY: s.height / 2, stroke: s.stroke, strokeWidth: s.strokeWidth, draggable: true });
    } else if (s.kind === 'arrow') {
      node = new KonvaGlobal.Arrow({ points: s.points ?? [0, 0, 10, 10], x: s.x, y: s.y, stroke: s.stroke, strokeWidth: s.strokeWidth, pointerLength: 12, pointerWidth: 12, draggable: true });
    } else if (s.kind === 'text') {
      node = new KonvaGlobal.Text({ x: s.x, y: s.y, width: s.width, text: s.text ?? '', fontSize: s.fontSize ?? 24, fill: s.fill ?? '#000', draggable: true });
    } else if (s.kind === 'blur') {
      const src = s.src ?? gaussianPatch(ctx, { x: s.x, y: s.y, width: s.width, height: s.height }, s.blurRadius);
      const img = await loadImage(src);
      if (isStale()) return null;
      node = new KonvaGlobal.Image({ image: img, x: s.x, y: s.y, width: s.width, height: s.height, draggable: true });
    } else if (s.kind === 'erase') {
      node = new KonvaGlobal.Rect({ x: s.x, y: s.y, width: s.width, height: s.height, fillPatternImage: new Image(), draggable: true });
      const pattern = await loadImage(checkerboard());
      if (isStale()) return null;
      (node as Konva.Rect).fillPatternImage(pattern);
    }
    if (!node) return null;
    tag(node, s.kind);
    node.scale({ x: s.scaleX, y: s.scaleY });
    if (s.opacity !== undefined) node.opacity(Math.min(1, Math.max(0, s.opacity)));
    hooks.wire(node);
    layer.add(node as Konva.Shape);
    // setTool only kills dragging on nodes present at toggle time; a rebuilt
    // node is born draggable:true, so re-kill it by the current tool.
    node.draggable(state.tool === 'select');
    tr.moveToTop();
    if (s.kind === 'base' && !preserveStage) {
      // Reopen the screenshot centered in a 1.5x (clamped 1500–6000) stage, as loadBaseImage does,
      // so restore's fitCanvas does not grow the leftover 800x600 stage and
      // shift every restored node by the overflow. A restore with a known
      // stage size already set it (and the anchor) before the loop.
      const size = initialStageSize(s.width * (s.scaleX || 1), s.height * (s.scaleY || 1));
      hooks.setStageSize(size.width, size.height);
      center.position({ x: size.width / 2, y: size.height / 2 });
    }
    layer.batchDraw();
    return node;
  }

  async function restore(snapshot: SceneSnapshot, isStale: () => boolean = () => false): Promise<void> {
    const { items, stageWidth, stageHeight } = snapshot;
    const hasStage = stageWidth > 0 && stageHeight > 0;
    layer.children.filter((n: Konva.Node) => n !== tr).forEach((n: Konva.Node) => n.destroy());
    tr.nodes([]);
    // Rebuild the exact stage the coords were taken in (anchor at its
    // center), before any node lands: resetting to the initial size and
    // re-fitting would shift every node by the overflow again.
    if (hasStage) {
      hooks.setStageSize(stageWidth, stageHeight);
      // Center from the *actual* coord size, not the serialized one:
      // setStageSize rounds the container to integer display px, so
      // stageWidth/2 can differ from coordSize()/2 by a fraction and
      // fitCanvas would shift every node by that fraction each restore.
      const cs = hooks.coordSize();
      center.position({ x: cs.width / 2, y: cs.height / 2 });
    }
    // Sequential: async rebuilds (base/paste/blur) must land in z-order,
    // or the base image loads last and covers everything drawn beneath it.
    for (const s of items) {
      if (isStale()) return; // a newer openFile superseded this restore
      await rebuild(s, isStale, hasStage);
      if (isStale()) return; // rebuild's async load landed after a newer open
    }
    // Fit once, with every node placed: fitting per node lets the base alone
    // grow/shift the stage, then the next node lands at its unshifted
    // serialized position and the relative positions are lost. With a known
    // stage size this is a no-op guard; legacy snapshots without one grow
    // once here, and the next serialize captures the grown size.
    hooks.fitCanvas();
    layer.batchDraw();
    hooks.scheduleFlowThumb();
  }

  hooks.serialize = (): SceneSnapshot => ({
    items: serializeNodes(layer.children.filter((n) => n !== tr)),
    // Stage size in stage coords (container size / zoom).
    stageWidth: stage.width() / stage.scaleX(),
    stageHeight: stage.height() / stage.scaleY(),
  });
  hooks.serializeNodes = serializeNodes;
  hooks.restore = restore;
  hooks.rebuild = rebuild;
}
export type { Kind };

