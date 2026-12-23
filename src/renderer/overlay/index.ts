import { normalizeRect, type Rect } from '../shared/geometry.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const dimTop = $('dim-top'), dimBottom = $('dim-bottom'), dimLeft = $('dim-left'), dimRight = $('dim-right');
const selection = $('selection');
const actions = $('actions');

let scaleFactor = 1;
let displayId = 0;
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

function onMove(e: MouseEvent): void {
  if (resumeAnchor) {
    current = normalizeRect(resumeAnchor.x, resumeAnchor.y, e.clientX, e.clientY);
    paint();
    return;
  }
  if (start) {
    current = normalizeRect(start.x, start.y, e.clientX, e.clientY);
    paint();
  }
}

window.addEventListener('mousedown', (e) => {
  if ((e.target as HTMLElement).closest?.('#actions')) return;
  actionsAnchor = null;
  start = { x: e.clientX, y: e.clientY };
  current = { x: e.clientX, y: e.clientY, width: 0, height: 0 };
  paint();
});
window.addEventListener('mousemove', onMove);
window.addEventListener('mouseup', (e) => {
  if (resumeAnchor) {
    resumeAnchor = null;
    if (current && current.width >= 2 && current.height >= 2) {
      actionsAnchor = { x: e.clientX, y: e.clientY };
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
      actionsAnchor = { x: e.clientX, y: e.clientY };
      paint();
    }
  }
});

$('btn-ok').addEventListener('click', () => {
  if (current && current.width >= 2 && current.height >= 2) {
    void window.tinyshot.capture({ rect: current, displayId, scaleFactor });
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
  scaleFactor = args.scaleFactor;
  displayId = args.displayId;
  paint();
});
paint();
