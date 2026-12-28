import { normalizeRect, rectContains, scaleRectToDisplay, windowRectToViewport, type Rect } from '../shared/geometry.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const dimTop = $('dim-top'), dimBottom = $('dim-bottom'), dimLeft = $('dim-left'), dimRight = $('dim-right');
const selection = $('selection');
const actions = $('actions');
const snapshot = $('snapshot') as HTMLImageElement;
const cursorImg = $('cursor-img') as HTMLImageElement;

let origin = { x: 0, y: 0 };
let withCursor = true;
let frozenCursor: { x: number; y: number } | null = null;
let cursorPng: string | null = null;
let cursorMono = false;
let cursorHotspot = { x: 0, y: 0 };
let cursorSize = { width: 32, height: 32 };
let cursorScaleFactor = 1;
let scaleFactor = 1;
let displaySize = { width: 0, height: 0 };

/**
 * Draw the standard arrow at device px (x, y), hotspot at (0, 0).
 * Polygon traced from the real 32px aero_arrow.cur glyph: it occupies only
 * 12x19 of the 32px bitmap, so `size` is the bitmap size (32 * scaleFactor),
 * not the glyph height.
 */
function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 32;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 12 * s, y + 12 * s);
  ctx.lineTo(x + 12 * s, y + 13 * s);
  ctx.lineTo(x + 4 * s, y + 14 * s);
  ctx.lineTo(x + 5 * s, y + 16 * s);
  ctx.lineTo(x + 8 * s, y + 19 * s);
  ctx.lineTo(x + 10 * s, y + 18 * s);
  ctx.lineTo(x + 7 * s, y + 13 * s);
  ctx.lineTo(x, y + 13 * s);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = Math.max(1, s);
  ctx.stroke();
}

/** Place the recorded cursor as its own <img> over the snapshot: no full-display re-encode. */
function placeCursor(): void {
  if (!frozenCursor) { cursorImg.hidden = true; return; }
  const hx = frozenCursor.x * scaleFactor;
  const hy = frozenCursor.y * scaleFactor;
  const ratio = scaleFactor / cursorScaleFactor;
  if (cursorPng) {
    cursorImg.src = cursorPng;
    // Monochrome cursors XOR against the background (black I on white, white on black).
    cursorImg.style.mixBlendMode = cursorMono ? 'difference' : 'normal';
  } else {
    // Polygon fallback: rasterize the arrow once onto a tiny canvas.
    const canvas = document.createElement('canvas');
    canvas.width = 32 * scaleFactor;
    canvas.height = 32 * scaleFactor;
    drawCursor(canvas.getContext('2d')!, 0, 0, 32 * scaleFactor);
    cursorImg.src = canvas.toDataURL('image/png');
    cursorImg.style.mixBlendMode = 'normal';
  }
  cursorImg.style.left = `${hx - cursorHotspot.x * ratio}px`;
  cursorImg.style.top = `${hy - cursorHotspot.y * ratio}px`;
  cursorImg.style.width = `${cursorSize.width * ratio}px`;
  cursorImg.style.height = `${cursorSize.height * ratio}px`;
  cursorImg.hidden = !withCursor;
}
let start: { x: number; y: number } | null = null;
let current: Rect | null = null;
let resumeAnchor: { x: number; y: number } | null = null;
let actionsAnchor: { x: number; y: number } | null = null;
// Hover-snap (Q78): top-level windows in virtual-screen DIP, topmost first.
let topWindows: Rect[] = [];
let hoverRect: Rect | null = null; // hovered window, in viewport px
let hoverPreview = false; // current is a hover preview, not a committed drag
let pressHover: Rect | null = null; // hoverRect at mousedown, for click-snap
const DRAG_THRESHOLD = 4;

function paint(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!current || current.width < 2 || current.height < 2) {
    dimTop.style.cssText = `left:0;top:0;width:${w}px;height:${h}px`;
    dimBottom.style.cssText = 'display:none';
    dimLeft.style.cssText = 'display:none';
    dimRight.style.cssText = 'display:none';
    selection.hidden = true;
    actions.hidden = true;
    return;
  }
  const { x, y, width, height } = current;
  dimTop.style.cssText = `left:0;top:0;width:${w}px;height:${y}px`;
  dimBottom.style.cssText = `left:0;top:${y + height}px;width:${w}px;height:${h - y - height}px`;
  dimLeft.style.cssText = `left:0;top:${y}px;width:${x}px;height:${height}px`;
  dimRight.style.cssText = `left:${x + width}px;top:${y}px;width:${w - x - width}px;height:${height}px`;
  selection.hidden = false;
  selection.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
  // Control block stays hidden while re-dragging or hovering a window
  // preview; it appears once a drag/click commits a selection.
  if (resumeAnchor || hoverPreview) {
    actions.hidden = true;
    return;
  }
  // Control block opens right next to the cursor (where the drag was lifted).
  const ax = actionsAnchor
    ? Math.max(0, Math.min(actionsAnchor.x + 12, w - 170))
    : Math.min(x + width + 8, w - 170);
  const ay = actionsAnchor
    ? Math.max(0, Math.min(actionsAnchor.y - 18, h - 48))
    : Math.min(y, h - 48);
  actions.hidden = false;
  actions.style.left = `${ax}px`;
  actions.style.top = `${ay}px`;
}

/** Mouse handling in virtual-screen coords; each window paints its own local slice. */
function handleMouse(type: string, vx: number, vy: number, fromActions: boolean): void {
  // A held drag can create a native text/image Range selection (blue
  // highlight) when the pointer crosses re-painted dim layers; drop it.
  window.getSelection()?.removeAllRanges();
  const x = vx - origin.x;
  const y = vy - origin.y;
  if (type === 'mousedown') {
    if (fromActions) return;
    actionsAnchor = null;
    pressHover = hoverRect;
    hoverPreview = false;
    start = { x, y };
    current = { x, y, width: 0, height: 0 };
    paint();
  } else if (type === 'mousemove') {
    if (resumeAnchor) {
      current = normalizeRect(resumeAnchor.x, resumeAnchor.y, x, y);
      paint();
    } else if (start) {
      // Below the threshold the press is still a click: keep the hover
      // preview; only a real move starts a freehand drag.
      if (Math.hypot(x - start.x, y - start.y) < DRAG_THRESHOLD) {
        if (pressHover) { current = pressHover; hoverPreview = true; }
        paint();
      } else {
        hoverPreview = false;
        current = normalizeRect(start.x, start.y, x, y);
        paint();
      }
    } else if (!current || hoverPreview) {
      updateHover(vx, vy, x, y);
    }
  } else if (type === 'mouseup') {
    if (resumeAnchor) {
      resumeAnchor = null;
      if (current && current.width >= 2 && current.height >= 2) {
        actionsAnchor = { x, y };
        paint();
      }
      return;
    }
    if (start) {
      // A click (no drag past the threshold) on a hovered window snaps to it.
      if (pressHover && Math.hypot(x - start.x, y - start.y) < DRAG_THRESHOLD) {
        start = null;
        current = pressHover;
        hoverPreview = false;
        actionsAnchor = { x, y };
        paint();
        return;
      }
      start = null;
      if (!current || current.width < 2 || current.height < 2) {
        current = null;
        paint();
      } else {
        actionsAnchor = { x, y };
        paint();
      }
    }
  }
}

/** Snap `current` to the topmost enumerated window under the cursor (Q78). */
function updateHover(vx: number, vy: number, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) {
    hoverRect = null;
    current = null;
    hoverPreview = false;
    paint();
    return;
  }
  const hit = topWindows.find((w) => rectContains(w, vx, vy));
  if (!hit) {
    hoverRect = null;
    current = null;
    hoverPreview = false;
    paint();
    return;
  }
  hoverRect = windowRectToViewport(hit, origin, displaySize.width, displaySize.height, window.innerWidth, window.innerHeight);
  current = hoverRect;
  hoverPreview = true;
  paint();
}

window.addEventListener('mousedown', (e) => {
  const fromActions = Boolean((e.target as HTMLElement).closest?.('#actions'));
  if (!fromActions) e.preventDefault();
  handleMouse('mousedown', e.clientX + origin.x, e.clientY + origin.y, fromActions);
  window.tinyshot.overlayMouse('mousedown', e.clientX + origin.x, e.clientY + origin.y);
});
window.addEventListener('dragstart', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  handleMouse('mousemove', e.clientX + origin.x, e.clientY + origin.y, false);
  window.tinyshot.overlayMouse('mousemove', e.clientX + origin.x, e.clientY + origin.y);
});
window.addEventListener('mouseup', (e) => {
  handleMouse('mouseup', e.clientX + origin.x, e.clientY + origin.y, false);
  window.tinyshot.overlayMouse('mouseup', e.clientX + origin.x, e.clientY + origin.y);
});
window.tinyshot.onOverlayMouse((msg) => handleMouse(msg.type, msg.x, msg.y, false));

$('btn-cursor').addEventListener('click', () => {
  withCursor = !withCursor;
  $('btn-cursor').setAttribute('aria-pressed', String(withCursor));
  cursorImg.hidden = !withCursor;
  window.tinyshot.setCursorPref(withCursor);
});
$('btn-ok').addEventListener('click', () => {
  if (current && current.width >= 2 && current.height >= 2) {
    // `current` is in viewport (CSS) px; the crop is taken in display
    // (DIP) px from the full-bounds snapshot. Rescale so a window
    // clamped to the work area still crops under the highlight.
    const rect = scaleRectToDisplay(current, displaySize.width, displaySize.height, window.innerWidth, window.innerHeight);
    void window.tinyshot.capture({ rect: { ...rect, x: rect.x + origin.x, y: rect.y + origin.y }, origin: { x: 0, y: 0 }, withCursor });
  }
});
$('btn-redrag').addEventListener('click', () => {
  if (!current) return;
  // Single click: top-left stays fixed, bottom-right follows the cursor until release.
  resumeAnchor = { x: current.x, y: current.y };
  actions.hidden = true;
});
$('btn-cancel').addEventListener('click', () => void window.tinyshot.closeOverlay());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void window.tinyshot.closeOverlay();
});

window.tinyshot.onOverlayInit((args) => {
  origin = args.origin;
  displaySize = args.bounds ?? { width: 0, height: 0 };
  (window as unknown as { __displaySize: { width: number; height: number } }).__displaySize = displaySize;
  (window as unknown as { __origin: { x: number; y: number } }).__origin = origin;
  if (args.dataUrl) snapshot.src = args.dataUrl;
  frozenCursor = args.cursor;
  cursorPng = args.cursorPng ?? null;
  cursorMono = Boolean(args.cursorMono);
  cursorHotspot = args.cursorHotspot;
  cursorSize = args.cursorSize;
  cursorScaleFactor = args.cursorScaleFactor || 1;
  scaleFactor = args.scaleFactor || 1;
  withCursor = args.withCursor;
  $('btn-cursor').setAttribute('aria-pressed', String(withCursor));
  topWindows = args.windows ?? [];
  (window as unknown as { __topWindows: Rect[] }).__topWindows = topWindows;
  (window as unknown as { __setTopWindows: (w: Rect[]) => void }).__setTopWindows = (w) => { topWindows = w; hoverRect = null; };
  placeCursor();
  paint();
});
paint();
