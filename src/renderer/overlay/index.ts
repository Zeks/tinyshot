import { normalizeRect, type Rect } from '../shared/geometry.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const dimTop = $('dim-top'), dimBottom = $('dim-bottom'), dimLeft = $('dim-left'), dimRight = $('dim-right');
const selection = $('selection');
const actions = $('actions');

let origin = { x: 0, y: 0 };
let start: { x: number; y: number } | null = null;
let current: Rect | null = null;
let resumeAnchor: { x: number; y: number } | null = null;
let actionsAnchor: { x: number; y: number } | null = null;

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
  // Control block stays hidden while re-dragging; it reappears on release.
  if (resumeAnchor) {
    actions.hidden = true;
    return;
  }
  // Control block opens right next to the cursor (where the drag was lifted).
  const ax = actionsAnchor
    ? Math.max(0, Math.min(actionsAnchor.x + 12, w - 130))
    : Math.min(x + width + 8, w - 130);
  const ay = actionsAnchor
    ? Math.max(0, Math.min(actionsAnchor.y - 18, h - 48))
    : Math.min(y, h - 48);
  actions.hidden = false;
  actions.style.left = `${ax}px`;
  actions.style.top = `${ay}px`;
}

/** Mouse handling in virtual-screen coords; each window paints its own local slice. */
function handleMouse(type: string, vx: number, vy: number, fromActions: boolean): void {
  const x = vx - origin.x;
  const y = vy - origin.y;
  if (type === 'mousedown') {
    if (fromActions) return;
    actionsAnchor = null;
    start = { x, y };
    current = { x, y, width: 0, height: 0 };
    paint();
  } else if (type === 'mousemove') {
    if (resumeAnchor) {
      current = normalizeRect(resumeAnchor.x, resumeAnchor.y, x, y);
      paint();
    } else if (start) {
      current = normalizeRect(start.x, start.y, x, y);
      paint();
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

window.addEventListener('mousedown', (e) => {
  const fromActions = Boolean((e.target as HTMLElement).closest?.('#actions'));
  handleMouse('mousedown', e.clientX + origin.x, e.clientY + origin.y, fromActions);
  window.tinyshot.overlayMouse('mousedown', e.clientX + origin.x, e.clientY + origin.y);
});
window.addEventListener('mousemove', (e) => {
  handleMouse('mousemove', e.clientX + origin.x, e.clientY + origin.y, false);
  window.tinyshot.overlayMouse('mousemove', e.clientX + origin.x, e.clientY + origin.y);
});
window.addEventListener('mouseup', (e) => {
  handleMouse('mouseup', e.clientX + origin.x, e.clientY + origin.y, false);
  window.tinyshot.overlayMouse('mouseup', e.clientX + origin.x, e.clientY + origin.y);
});
window.tinyshot.onOverlayMouse((msg) => handleMouse(msg.type, msg.x, msg.y, false));

$('btn-ok').addEventListener('click', () => {
  if (current && current.width >= 2 && current.height >= 2) {
    void window.tinyshot.capture({ rect: { ...current, x: current.x + origin.x, y: current.y + origin.y }, origin: { x: 0, y: 0 } });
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
  (window as unknown as { __origin: { x: number; y: number } }).__origin = origin;
  paint();
});
paint();
