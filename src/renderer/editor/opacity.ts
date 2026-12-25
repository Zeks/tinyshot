import type { EditorContext } from './context.js';

/** Gap below the selection's bottom edge and the slider (container px). */
export const OPACITY_GAP = 12;

/** Place the slider below `corner` (the selection's bottom-right corner,
 *  container px): `gap` below the corner, with its right edge aligned to
 *  the corner's x. No clamping: a narrow selection near the left edge
 *  leaves `left` negative and one near the bottom leaves `top` past the
 *  holder, both still visible (the holder has no overflow clipping). */
export function opacityControlPosition(
  corner: { x: number; y: number },
  size: { width: number; height: number },
  gap = OPACITY_GAP,
): { left: number; top: number } {
  return { left: corner.x - size.width, top: corner.y + gap };
}

/** A small DOM opacity slider below the total selection (the union of
 *  `tr.nodes()`), right-edge aligned with it. Created dynamically and
 *  appended to the stage holder after Konva's `.konvajs-content`, so
 *  `holder.firstElementChild` stays the Konva content div. A rAF loop
 *  repositions it, so it follows drags, resizes, zoom, stage growth and
 *  every `tr.nodes()` change without hooking each selection site. */
export function initOpacity(ctx: EditorContext): void {
  const { layer, tr, holder, hooks } = ctx;

  const el = document.createElement('div');
  el.id = 'opacityControl';
  el.hidden = true;
  el.innerHTML = `<span>Opacity</span><input id="opacityRange" type="range" min="0" max="100" step="1" value="100" aria-label="Selection opacity" /><output id="opacityValue">100%</output>`;
  holder.appendChild(el);
  const input = el.querySelector<HTMLInputElement>('#opacityRange')!;
  const output = el.querySelector<HTMLOutputElement>('#opacityValue')!;

  let started = false; // a pushUndo already happened for this slider drag
  let dragging = false; // pointer is down on the slider: don't fight its value
  const apply = (pct: number): void => {
    tr.nodes().forEach((n) => n.opacity(pct / 100));
    layer.batchDraw();
  };
  input.addEventListener('input', () => {
    if (!started) { hooks.pushUndo(); started = true; }
    apply(Number(input.value));
    output.textContent = `${input.value}%`;
  });
  input.addEventListener('change', () => {
    started = false;
    dragging = false;
    hooks.scheduleAutoSave();
  });
  input.addEventListener('pointerdown', () => { dragging = true; });
  // Pressing the slider must not start a draw (wrap fallback) or a node drag.
  el.addEventListener('mousedown', (e) => e.stopPropagation());

  let lastKey = '';
  const sync = (): void => {
    requestAnimationFrame(sync);
    const nodes = tr.nodes();
    if (!nodes.length) {
      if (!el.hidden) { el.hidden = true; lastKey = ''; }
      return;
    }
    const bounds = hooks.liveBoundsFor(nodes);
    if (!bounds) {
      if (!el.hidden) { el.hidden = true; lastKey = ''; }
      return;
    }
    if (el.hidden) { el.hidden = false; lastKey = ''; }
    const corner = hooks.zoom({ x: bounds.x + bounds.width, y: bounds.y + bounds.height });
    const key = `${corner.x.toFixed(1)},${corner.y.toFixed(1)}`;
    if (el.offsetWidth && el.offsetHeight && key !== lastKey) {
      const pos = opacityControlPosition(corner, { width: el.offsetWidth, height: el.offsetHeight });
      el.style.left = `${pos.left}px`;
      el.style.top = `${pos.top}px`;
      lastKey = key;
    }
    if (!dragging) {
      const pct = Math.round((nodes[0].opacity() ?? 1) * 100);
      if (Number(input.value) !== pct) {
        input.value = String(pct);
        output.textContent = `${pct}%`;
      }
    }
  };
  requestAnimationFrame(sync);
}
