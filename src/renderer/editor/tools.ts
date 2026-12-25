import type Konva from 'konva';
import { normalizeRect, textFontSize, type Rect } from '../shared/geometry.js';
import { $, color, KonvaGlobal, strokeWidth, type EditorContext } from './context.js';
import { checkerboard, gaussianPatch } from './scene.js';
import { kindOf, loadImage, tag, type Kind, type Tool } from './types.js';

export function initTools(ctx: EditorContext): void {
  const { stage, layer, tr, holder, state, hooks } = ctx;

  // Group drag is Konva Transformer's built-in multi-node proxy: no manual sync.
  function wire(node: Konva.Node): void {
    node.on('click tap', (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (state.suppressClick) { state.suppressClick = false; return; } // click after a draw must not re-select what's underneath
      if (e.evt.ctrlKey || e.evt.metaKey) {
        const sel = tr.nodes();
        tr.nodes(sel.includes(node) ? sel.filter((n) => n !== node) : [...sel, node]);
      } else {
        tr.nodes([node]);
        tr.keepRatio(kindOf(node) === 'paste' || kindOf(node) === 'base' || kindOf(node) === 'blur');
      }
      layer.batchDraw();
    });
    // Right-click selects the node (keeping an existing multi-selection)
    // and pops the native canvas menu at the raw click.
    node.on('contextmenu', (e: Konva.KonvaEventObject<MouseEvent>) => {
      e.evt.preventDefault();
      if (state.suppressClick) { state.suppressClick = false; return; }
      if (!tr.nodes().includes(node)) {
        tr.nodes([node]);
        tr.keepRatio(kindOf(node) === 'paste' || kindOf(node) === 'base' || kindOf(node) === 'blur');
        layer.batchDraw();
      }
      hooks.showCanvasMenu(node, e.evt.clientX, e.evt.clientY);
    });
    node.dragBoundFunc((pos) => hooks.boundDrag(node, pos));
    // Canvas must expand live as the item is moved/resized, not only on release.
    node.on('dragmove transformmove', () => hooks.growCanvas());
    node.on('dragstart transformstart', hooks.pushUndo);
    node.on('dragend transformend', () => {
      if (kindOf(node) === 'blur' && node instanceof KonvaGlobal.Image) {
        const r = node.getClientRect({ relativeTo: stage });
        const patch = gaussianPatch(ctx, { x: r.x, y: r.y, width: r.width, height: r.height });
        if (patch) void loadImage(patch).then((img) => { node.image(img); layer.batchDraw(); });
      }
      hooks.fitCanvas();
      hooks.scheduleAutoSave();
    });
  }

  function makeNode(kind: Kind, r: Rect): Konva.Node {
    if (kind === 'rect') return new KonvaGlobal.Rect({ x: r.x, y: r.y, width: r.width, height: r.height, stroke: color(), strokeWidth: strokeWidth(), draggable: true });
    if (kind === 'ellipse') return new KonvaGlobal.Ellipse({ x: r.x + r.width / 2, y: r.y + r.height / 2, radiusX: r.width / 2, radiusY: r.height / 2, stroke: color(), strokeWidth: strokeWidth(), draggable: true });
    if (kind === 'arrow') return new KonvaGlobal.Arrow({ points: [r.x, r.y, r.x + r.width, r.y + r.height], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12, draggable: true });
    if (kind === 'erase') {
      const node = new KonvaGlobal.Rect({ x: r.x, y: r.y, width: r.width, height: r.height, draggable: true });
      void loadImage(checkerboard()).then((img) => { node.fillPatternImage(img); layer.batchDraw(); });
      return node;
    }
    // blur: Gaussian-blurred patch of the underlying base image
    const patch = gaussianPatch(ctx, r);
    const img = new Image();
    img.src = patch;
    return new KonvaGlobal.Image({ image: img, x: r.x, y: r.y, width: r.width, height: r.height, draggable: true });
  }

  /** After a text drag: show a blinking-caret textarea over the dragged area; Enter/blur commits it.
   *  The box grows horizontally as the user types (width follows the longest
   *  line, so text never wraps) and only grows vertically when Shift+Enter
   *  adds lines — never shrinking below the drag. */
  function startTextEdit(r: Rect): void {
    const fontSize = textFontSize(r.height);
    // The textarea is a DOM overlay in container px, so zoom the stage rect back out.
    const scale = stage.scaleX();
    const d = hooks.zoom({ x: r.x, y: r.y });
    const ta = document.createElement('textarea');
    ta.className = 'textEdit';
    ta.rows = 1; // height is content-driven (see grow below); the default 2 rows would mask one-line growth
    // The right edge is the anchor (right-aligned text, caret pinned there):
    // growth extends leftwards from it, never past the dragged minimums.
    const right = d.x + r.width * scale;
    const minWidth = r.width * scale;
    const minHeight = r.height * scale;
    let curWidth = minWidth;
    const measurer = document.createElement('canvas').getContext('2d')!;
    measurer.font = `${fontSize * scale}px Arial, sans-serif`;
    const longestLineWidth = (): number =>
      Math.max(0, ...ta.value.split('\n').map((line) => measurer.measureText(line).width));
    ta.style.left = `${d.x}px`;
    ta.style.top = `${d.y}px`;
    ta.style.width = `${r.width * scale}px`;
    ta.style.height = `${r.height * scale}px`;
    ta.style.fontSize = `${fontSize * scale}px`;
    ta.style.color = color();
    ta.style.textAlign = 'right';
    holder.appendChild(ta);
    // Bold blinking caret bar pinned to the right edge of the dragged area.
    const caretBar = document.createElement('div');
    caretBar.className = 'textCaret';
    caretBar.style.left = `${d.x + r.width * scale - 6}px`;
    caretBar.style.top = `${d.y + 2}px`;
    caretBar.style.height = `${Math.max(4, r.height * scale - 4)}px`;
    holder.appendChild(caretBar);
    // Width follows the longest line (text never wraps); height follows the
    // line count. Setting the width first keeps scrollHeight honest.
    const grow = (): void => {
      curWidth = Math.max(minWidth, longestLineWidth() + 2); // +2 for the dashed border
      ta.style.width = `${curWidth}px`;
      ta.style.left = `${right - curWidth}px`;
      ta.style.height = 'auto';
      const height = Math.max(minHeight, ta.scrollHeight);
      ta.style.height = `${height}px`;
      caretBar.style.height = `${Math.max(4, height - 4)}px`;
    };
    ta.addEventListener('input', grow);
    grow();
    let done = false;
    const finish = (commit: boolean): void => {
      if (done) return;
      done = true;
      const value = ta.value;
      ta.remove();
      caretBar.remove();
      // Cancel (Esc / empty) drops back to select; a commit keeps the
      // text tool ticked so the next drag starts another text box.
      if (!commit) { hooks.setTool('select'); return; }
      if (!value) return;
      // Keep the grown width (so the committed text does not re-wrap) and
      // the dragged right edge: x shifts left as the box grew leftwards.
      const nodeWidth = curWidth / scale;
      const node = new KonvaGlobal.Text({ x: r.x + r.width - nodeWidth, y: r.y, width: nodeWidth, align: 'right', text: value, fontSize, fill: color(), draggable: true });
      tag(node, 'text');
      wire(node);
      layer.add(node as Konva.Shape);
      tr.moveToTop();
      tr.nodes([node]);
      hooks.setTool(state.tool);
      hooks.fitCanvas();
      hooks.scheduleAutoSave();
    };
    ta.addEventListener('keydown', (e) => {
      // Plain Enter commits; Shift+Enter falls through to the textarea's
      // default newline, then the 'input' handler grows the box vertically.
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') finish(false);
    });
    ta.addEventListener('blur', () => finish(true));
    ta.focus();
  }

  function startDraw(p: { x: number; y: number }): void {
    hooks.pushUndo(); // snapshot before the draw mutates anything (text commits on blur)
    const q = hooks.ensureStageContains(p, true);
    state.dragStart = q;
    // Arrows preview as a live arrow; other tools as a translucent rect.
    state.preview = state.tool === 'arrow'
      ? new KonvaGlobal.Arrow({ points: [q.x, q.y, q.x, q.y], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12 })
      : new KonvaGlobal.Rect({ x: q.x, y: q.y, width: 0, height: 0, fill: 'rgba(26,127,55,0.25)', stroke: '#1a7f37' });
    layer.add(state.preview as Konva.Shape);
  }

  function updateDraw(p: { x: number; y: number }): void {
    if (!state.dragStart || !state.preview) return;
    const q = hooks.ensureStageContains(p, false);
    if (state.preview instanceof KonvaGlobal.Arrow) {
      state.preview.points([state.dragStart.x, state.dragStart.y, q.x, q.y]);
    } else {
      const r = normalizeRect(state.dragStart.x, state.dragStart.y, q.x, q.y);
      state.preview.position({ x: r.x, y: r.y });
      state.preview.width(r.width);
      state.preview.height(r.height);
    }
    layer.batchDraw();
  }

  function finishDraw(end: { x: number; y: number }): void {
    if (!state.dragStart || !state.preview) return;
    const start = state.dragStart;
    const q = hooks.ensureStageContains(end, false);
    const r = normalizeRect(start.x, start.y, q.x, q.y);
    state.preview.destroy();
    state.preview = null;
    state.dragStart = null;
    // An arrow is a line, not an area: a vertical/horizontal drag has a
    // zero-size rect, so require length, not both dimensions.
    if (state.tool === 'arrow' ? Math.hypot(q.x - start.x, q.y - start.y) < 3 : r.width < 3 || r.height < 3) return;
    if (state.tool === 'text') { startTextEdit(r); return; }
    const kind = state.tool as Exclude<Tool, 'select' | 'text'>;
    const node = kind === 'arrow'
      ? new KonvaGlobal.Arrow({ points: [start.x, start.y, q.x, q.y], stroke: color(), strokeWidth: strokeWidth(), pointerLength: 12, pointerWidth: 12, draggable: true })
      : makeNode(kind, r);
    tag(node, kind);
    wire(node);
    layer.add(node as Konva.Shape);
    tr.moveToTop();
    tr.nodes([node]); // every created element is immediately selected, framed with handles
    tr.keepRatio(kind === 'blur');
    state.suppressClick = true; // the click following this mouseup must not re-select the item underneath
    // Keep the tool ticked (re-applying draggable(false) to the new node)
    // so the next drag draws another one without reclicking the button.
    hooks.setTool(state.tool);
    hooks.fitCanvas();
    hooks.scheduleAutoSave();
  }

  hooks.wire = wire;
  hooks.makeNode = makeNode;
  hooks.startTextEdit = startTextEdit;
  hooks.startDraw = startDraw;
  hooks.updateDraw = updateDraw;
  hooks.finishDraw = finishDraw;

  stage.on('mousedown', () => {
    if (state.tool === 'select') return;
    startDraw(hooks.pointerPos());
  });
  // Drags starting in the grey margin outside the stage must also draw.
  ctx.wrap.addEventListener('mousedown', (e) => {
    if (state.tool === 'select' || (holder.firstElementChild as HTMLElement).contains(e.target as Node)) return;
    startDraw(hooks.stageCoords(e));
  });
  window.addEventListener('mousemove', (e) => { if (state.dragStart && state.preview) updateDraw(hooks.stageCoords(e)); });
  window.addEventListener('mouseup', (e) => { if (state.dragStart && state.preview) finishDraw(hooks.stageCoords(e)); });

  // Ctrl-drag on empty canvas: rubber-band multi-select, then drag the group together.
  stage.on('mousedown', (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (state.tool !== 'select' || !e.evt.ctrlKey || e.target !== stage) return;
    state.selStart = hooks.pointerPos();
    state.selPreview = new KonvaGlobal.Rect({ x: state.selStart.x, y: state.selStart.y, width: 0, height: 0, fill: 'rgba(26,127,55,0.15)', stroke: '#1a7f37', strokeWidth: 1, dash: [4, 4] });
    layer.add(state.selPreview as Konva.Shape);
  });
  stage.on('mousemove', () => {
    if (!state.selStart || !state.selPreview) return;
    const r = normalizeRect(state.selStart.x, state.selStart.y, hooks.pointerPos().x, hooks.pointerPos().y);
    state.selPreview.position({ x: r.x, y: r.y });
    state.selPreview.width(r.width);
    state.selPreview.height(r.height);
    layer.batchDraw();
  });
  stage.on('mouseup', () => {
    if (!state.selStart || !state.selPreview) return;
    const r = normalizeRect(state.selStart.x, state.selStart.y, hooks.pointerPos().x, hooks.pointerPos().y);
    state.selPreview.destroy();
    state.selPreview = null;
    state.selStart = null;
    state.suppressClick = true; // the click that follows must not clear the new selection
    const picked = layer.children.filter((n: Konva.Node) => {
      if (n === tr) return false;
      const cr = n.getClientRect({ relativeTo: stage });
      return cr.x < r.x + r.width && cr.x + cr.width > r.x && cr.y < r.y + r.height && cr.y + cr.height > r.y;
    });
    tr.nodes(picked as Konva.Shape[]);
    layer.batchDraw();
  });
  stage.on('click tap', (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (state.suppressClick) { state.suppressClick = false; return; }
    if (e.target === stage) { tr.nodes([]); layer.batchDraw(); }
  });

  // Toolbar: split shape button + single-key shortcuts (physical e.code, Russian layout safe).
  const shapeMain = $('shapeMain');
  const shapeGroup = shapeMain.closest('.split') as HTMLElement;
  const shapeChevron = $('shapeChevron');
  const shapeIcons: Record<'rect' | 'ellipse', string> = {
    rect: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    ellipse: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="8" ry="6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  };
  const shapeTitles: Record<'rect' | 'ellipse', string> = { rect: 'Rectangle (R)', ellipse: 'Ellipse (O)' };

  function setTool(t: Tool): void {
    state.tool = t;
    if (t === 'rect' || t === 'ellipse') {
      state.lastShape = t;
      shapeMain.innerHTML = shapeIcons[t];
      shapeMain.title = shapeTitles[t];
      shapeMain.dataset.tool = t;
    }
    document.querySelectorAll<HTMLButtonElement>('#toolbar [data-tool]').forEach((b) => {
      const on = b.dataset.tool === t;
      b.classList.toggle('active', on);
      if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(on));
    });
    // While a draw tool is active, pressing on an item must draw, not drag it.
    layer.children.forEach((n: Konva.Node) => { if (n !== tr && n !== state.preview) n.draggable(t === 'select'); });
  }
  hooks.setTool = setTool;

  function closeShapeMenu(): void {
    shapeGroup.classList.remove('open');
    shapeChevron.setAttribute('aria-expanded', 'false');
  }
  document.querySelectorAll<HTMLButtonElement>('#toolbar [data-tool]').forEach((b) => {
    if (b.id === 'shapeMain') return; // split-button main has its own handler (last shape)
    b.addEventListener('click', () => { setTool(b.dataset.tool as Tool); closeShapeMenu(); });
  });
  shapeMain.addEventListener('click', () => setTool(state.lastShape));
  shapeChevron.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = shapeGroup.classList.toggle('open');
    shapeChevron.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => { if (!shapeGroup.contains(e.target as Node)) closeShapeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeShapeMenu(); });
  const toolKeys: Record<string, Tool> = { KeyV: 'select', KeyR: 'rect', KeyO: 'ellipse', KeyA: 'arrow', KeyB: 'blur', KeyT: 'text', KeyE: 'erase' };
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = toolKeys[e.code];
    if (t) setTool(t);
  });
  // Esc resets the current instrument back to selection (a mid-draw Esc
  // just cancels the preview, keeping the tool). The text textarea has
  // its own Esc, handled in startTextEdit.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (state.dragStart && state.preview) {
      state.preview.destroy();
      state.preview = null;
      state.dragStart = null;
      return;
    }
    setTool('select');
  });
}

