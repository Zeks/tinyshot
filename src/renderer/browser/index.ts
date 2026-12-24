interface TreeNode {
  name: string;
  path: string;
  count: number;
  children: TreeNode[];
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const treeEl = $('tree');
const gridEl = $('grid');
const gridTitle = $('gridTitle');
const appBarCount = $('appBarCount');
const emptyEl = $('empty');
const thumbSize = $<HTMLInputElement>('thumbSize');
const thumbOut = $<HTMLOutputElement>('thumbOut');

let thumbPx = Number(localStorage.getItem('browserThumbSize')) || 180;
thumbPx = Math.min(600, Math.max(40, thumbPx));
thumbSize.value = String(thumbPx);
thumbOut.textContent = `${thumbPx}px`;
gridEl.style.setProperty('--thumb', `${thumbPx}px`);

let selectedDir: string | null = null;
let files: string[] = [];
let selected = new Set<string>();
let anchorFile: string | null = null;
let listGen = 0;

// Preserved across reloads (e.g. after Scrap), so deleting never collapses.
let expanded = new Set<string>();

function renderTree(nodes: TreeNode[], parent: HTMLElement, depth: number): void {
  for (const node of nodes) {
    const row = document.createElement('div');
    row.className = 'treeRow';
    row.style.paddingLeft = `${6 + depth * 16}px`;
    row.dataset.path = node.path;
    const twisty = document.createElement('span');
    twisty.className = 'twisty';
    twisty.textContent = node.children.length ? (expanded.has(node.path) ? '▾' : '▸') : '·';
    const label = document.createElement('span');
    label.textContent = node.name;
    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = String(node.count);
    row.append(twisty, label, count);
    row.addEventListener('click', (e) => {
      if (node.children.length && (e.target as HTMLElement) === twisty) {
        if (expanded.has(node.path)) expanded.delete(node.path); else expanded.add(node.path);
        void loadTree();
        return;
      }
      selectDir(node);
    });
    parent.appendChild(row);
    if (node.children.length && expanded.has(node.path)) {
      const kids = document.createElement('div');
      parent.appendChild(kids);
      renderTree(node.children, kids, depth + 1);
    }
  }
}

async function loadTree(): Promise<void> {
  const nodes = (await window.tinyshot.browserTree()) as unknown as TreeNode[];
  treeEl.replaceChildren();
  // Root row: every screenshot under the target folder.
  const root = document.createElement('div');
  root.className = 'treeRow';
  root.dataset.path = '';
  root.innerHTML = '<span class="twisty">▾</span><span>Everything (incl. scrap)</span>';
  root.addEventListener('click', () => selectDir(null));
  treeEl.appendChild(root);
  renderTree(nodes, treeEl, 0);
  if (selectedDir) {
    treeEl.querySelector(`.treeRow[data-path="${CSS.escape(selectedDir)}"]`)?.classList.add('selected');
  } else {
    root.classList.add('selected');
  }
}

function selectDir(node: TreeNode | null): void {
  selectedDir = node?.path ?? null;
  gridTitle.textContent = node ? node.name : 'Everything (incl. scrap)';
  treeEl.querySelectorAll('.treeRow').forEach((r) => r.classList.remove('selected'));
  const row = node ? treeEl.querySelector(`.treeRow[data-path="${CSS.escape(node.path)}"]`) : treeEl.firstElementChild;
  row?.classList.add('selected');
  selected.clear();
  anchorFile = null;
  void loadGrid();
}

let rootPath: string | null = null;

async function loadGrid(): Promise<void> {
  const gen = ++listGen;
  const target = selectedDir ?? rootPath;
  if (!target) { files = []; renderGrid(); return; }
  files = await window.tinyshot.browserList(target);
  if (gen !== listGen) return; // a newer selection superseded this load
  appBarCount.textContent = `${files.length} screenshot${files.length === 1 ? '' : 's'}`;
  renderGrid();
}

// Windowed rendering: only the first batch (viewport + overscan rows) exists
// in the DOM; scrolling appends the next batch. Thumbnails decode in main,
// so they go through a concurrency-limited queue sorted by distance to the
// viewport centre — visible thumbnails first, then the nearest below.
let renderedCount = 0;
let thumbQueue: HTMLImageElement[] = [];
let thumbActive = 0;
let thumbGen = 0;

function batchSize(): number {
  const cols = Math.max(1, Math.floor((gridEl.clientWidth - 24) / (thumbPx + 12)));
  const rowH = thumbPx * 0.625 + 36; // 16/10 thumbs + label/padding
  const rows = Math.ceil(gridEl.clientHeight / rowH) + 2; // + overscan
  return Math.min(200, Math.max(24, cols * rows));
}

function pumpThumbs(): void {
  const centre = gridEl.getBoundingClientRect();
  const cy = centre.top + centre.height / 2;
  thumbQueue.sort((a, b) => {
    const d = (img: HTMLImageElement): number => {
      const r = img.getBoundingClientRect();
      return Math.abs(r.top + r.height / 2 - cy);
    };
    return d(a) - d(b);
  });
  while (thumbActive < 3 && thumbQueue.length) {
    const img = thumbQueue.shift()!;
    const gen = thumbGen;
    thumbActive++;
    void window.tinyshot.browserThumb({ file: img.dataset.file!, width: thumbPx }).then((src) => {
      thumbActive--;
      if (gen === thumbGen && src && img.isConnected) img.src = src;
      pumpThumbs();
    }).catch(() => { thumbActive--; pumpThumbs(); });
  }
}

function resetGrid(): void {
  thumbGen++;
  thumbQueue = [];
  thumbActive = 0;
  renderedCount = 0;
  gridEl.replaceChildren();
  emptyEl.hidden = files.length > 0;
}

function appendBatch(): void {
  if (renderedCount >= files.length) return;
  const slice = files.slice(renderedCount, renderedCount + batchSize());
  renderedCount += slice.length;
  for (const file of slice) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.file = file;
    if (isScrapPath(file)) {
      cell.classList.add('scrapped');
      const badge = document.createElement('span');
      badge.className = 'scrapBadge';
      badge.textContent = '🗑️';
      badge.title = 'Already in scrapheap — deleting is permanent (Shift+Del)';
      cell.appendChild(badge);
    }
    const img = document.createElement('img');
    img.dataset.file = file;
    img.alt = file.split(/[\\/]/).pop() ?? '';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = img.alt;
    cell.append(img, name);
    cell.addEventListener('click', (e) => clickCell(file, e));
    cell.addEventListener('dblclick', () => void window.tinyshot.browserOpen(file));
    cell.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!selected.has(file)) { selected = new Set([file]); anchorFile = file; paintSelection(); }
      showContextMenu(file, e.clientX, e.clientY);
    });
    gridEl.appendChild(cell);
    thumbQueue.push(img);
  }
  pumpThumbs();
}

/** Append batches until the viewport + overscan is filled (layout is
 *  stable: placeholder images have a fixed aspect-ratio). */
function fillViewport(): void {
  while (renderedCount < files.length && gridEl.scrollHeight - gridEl.scrollTop <= gridEl.clientHeight + 500) {
    appendBatch();
  }
}

let scrollRaf = 0;
gridEl.addEventListener('scroll', () => {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    if (gridEl.scrollTop + gridEl.clientHeight >= gridEl.scrollHeight - 500) fillViewport();
  });
});

function renderGrid(): void {
  resetGrid();
  gridEl.scrollTop = 0;
  fillViewport();
}

function paintSelection(): void {
  gridEl.querySelectorAll('.cell').forEach((c) => c.classList.toggle('selected', selected.has((c as HTMLElement).dataset.file!)));
}

function clickCell(file: string, e: MouseEvent): void {
  if (e.shiftKey && anchorFile && files.includes(anchorFile)) {
    const a = files.indexOf(anchorFile);
    const b = files.indexOf(file);
    selected = new Set(files.slice(Math.min(a, b), Math.max(a, b) + 1));
  } else if (e.ctrlKey || e.metaKey) {
    if (selected.has(file)) selected.delete(file); else selected.add(file);
    anchorFile = file;
  } else {
    selected = new Set([file]);
    anchorFile = file;
  }
  paintSelection();
}

function isScrapPath(file: string): boolean {
  return file.split(/[\\/]+/).includes('scrap');
}

function selectedFiles(): string[] {
  return files.filter((f) => selected.has(f));
}

let ctxMenu: HTMLDivElement | null = null;
function closeCtxMenu(): void { ctxMenu?.remove(); ctxMenu = null; }
function showContextMenu(file: string, x: number, y: number): void {
  closeCtxMenu();
  const targets = selectedFiles();
  const menu = document.createElement('div');
  menu.className = 'ctxMenu';
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  const add = (label: string, fn: () => Promise<void>, danger = false): void => {
    const b = document.createElement('button');
    b.textContent = label;
    if (danger) b.className = 'danger';
    b.addEventListener('click', () => { closeCtxMenu(); void fn(); });
    menu.appendChild(b);
  };
  add('Open', () => window.tinyshot.browserOpen(targets[0] ?? file));
  add(`Copy${targets.length > 1 ? ` (${targets.length})` : ''}  (Ctrl+C)`, () => window.tinyshot.browserCopy(targets));
  add('Reveal in Explorer', () => window.tinyshot.browserReveal(file));
  add('Copy path', () => window.tinyshot.browserCopyPath(file));
  const scrapped = targets.filter(isScrapPath);
  add(scrapped.length ? (targets.length > 1 ? `Delete permanently ${targets.length}…` : 'Delete permanently…')
    : (targets.length > 1 ? `Scrap ${targets.length}…` : 'Scrap…'),
    () => deleteSelected(false), true);
  document.body.appendChild(menu);
  ctxMenu = menu;
}
document.addEventListener('click', closeCtxMenu);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCtxMenu(); });

/** Live files go to the scrapheap; already-scrapped ones are deleted
 *  permanently — Shift+Del skips the confirmation, anything else asks. */
async function deleteSelected(shift: boolean): Promise<void> {
  const targets = selectedFiles();
  if (!targets.length) return;
  const scrapped = targets.filter(isScrapPath);
  const live = targets.filter((f) => !isScrapPath(f));
  if (scrapped.length && !shift) {
    const msg = `${scrapped.length} selected screenshot${scrapped.length > 1 ? 's are' : ' is'} already in the scrapheap.\nDelete ${scrapped.length > 1 ? 'them' : 'it'} permanently?${live.length ? `\n\n${live.length} other selected screenshot${live.length > 1 ? 's will' : ' will'} be moved to the scrapheap.` : ''}`;
    if (!window.confirm(msg)) return;
  }
  for (const f of live) await window.tinyshot.scrap(f);
  for (const f of scrapped) await window.tinyshot.browserDeletePermanently(f);
  selected.clear();
  anchorFile = null;
  await loadTree();
  await loadGrid();
}

let thumbRenderTimer = 0;
/** Resize thumbnails live; re-request decodes once the size settles. */
function setThumbPx(px: number): void {
  thumbPx = Math.min(600, Math.max(40, Math.round(px / 10) * 10));
  thumbSize.value = String(thumbPx);
  thumbOut.textContent = `${thumbPx}px`;
  gridEl.style.setProperty('--thumb', `${thumbPx}px`);
  localStorage.setItem('browserThumbSize', String(thumbPx));
  clearTimeout(thumbRenderTimer);
  thumbRenderTimer = window.setTimeout(renderGrid, 120);
}

thumbSize.addEventListener('input', () => setThumbPx(Number(thumbSize.value)));

// Ctrl+wheel zooms thumbnails (plain wheel still scrolls).
gridEl.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  setThumbPx(thumbPx * (e.deltaY < 0 ? 1.1 : 0.9));
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && !e.shiftKey) {
    e.preventDefault();
    const targets = selected.size ? [...selected] : anchorFile ? [anchorFile] : [];
    if (targets.length) void window.tinyshot.browserCopy(targets);
  } else if (e.key === 'Enter' && selected.size) {
    e.preventDefault();
    void window.tinyshot.browserOpen(selectedFiles()[0]);
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) {
    e.preventDefault();
    void deleteSelected(e.shiftKey);
  }
});

void (async () => {
  rootPath = await window.tinyshot.browserRoot();
  const nodes = (await window.tinyshot.browserTree()) as unknown as TreeNode[];
  expanded = new Set(nodes.map((n) => n.path)); // top-level folders expanded
  await loadTree();
  void loadGrid();
})();
