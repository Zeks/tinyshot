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

function renderTree(nodes: TreeNode[], parent: HTMLElement, depth: number, expanded: Set<string>): void {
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
        void loadTree(expanded);
        return;
      }
      selectDir(node);
    });
    parent.appendChild(row);
    if (node.children.length && expanded.has(node.path)) {
      const kids = document.createElement('div');
      parent.appendChild(kids);
      renderTree(node.children, kids, depth + 1, expanded);
    }
  }
}

async function loadTree(expanded: Set<string>): Promise<void> {
  const nodes = (await window.tinyshot.browserTree()) as unknown as TreeNode[];
  treeEl.replaceChildren();
  // Root row: every screenshot under the target folder.
  const root = document.createElement('div');
  root.className = 'treeRow';
  root.dataset.path = '';
  root.innerHTML = '<span class="twisty">▾</span><span>All screenshots</span>';
  root.addEventListener('click', () => selectDir(null));
  treeEl.appendChild(root);
  renderTree(nodes, treeEl, 0, expanded);
  if (selectedDir) {
    treeEl.querySelector(`.treeRow[data-path="${CSS.escape(selectedDir)}"]`)?.classList.add('selected');
  } else {
    root.classList.add('selected');
  }
}

function selectDir(node: TreeNode | null): void {
  selectedDir = node?.path ?? null;
  gridTitle.textContent = node ? node.name : 'All screenshots';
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
  renderGrid();
}

function renderGrid(): void {
  gridEl.replaceChildren();
  emptyEl.hidden = files.length > 0;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const img = e.target as HTMLImageElement;
      void window.tinyshot.browserThumb({ file: img.dataset.file!, width: thumbPx }).then((src) => {
        if (src) img.src = src;
      });
    }
  }, { root: gridEl, rootMargin: '200px' });
  for (const file of files) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.file = file;
    const img = document.createElement('img');
    img.dataset.file = file;
    img.alt = file.split(/[\\/]/).pop() ?? '';
    img.loading = 'lazy';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = img.alt;
    cell.append(img, name);
    cell.addEventListener('click', (e) => clickCell(file, e));
    cell.addEventListener('dblclick', () => void window.tinyshot.browserOpen(file));
    gridEl.appendChild(cell);
    io.observe(img);
  }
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
  gridEl.querySelectorAll('.cell').forEach((c) => c.classList.toggle('selected', selected.has((c as HTMLElement).dataset.file!)));
}

thumbSize.addEventListener('input', () => {
  thumbPx = Number(thumbSize.value);
  thumbOut.textContent = `${thumbPx}px`;
  gridEl.style.setProperty('--thumb', `${thumbPx}px`);
  localStorage.setItem('browserThumbSize', String(thumbPx));
  renderGrid(); // re-request thumbnails at the new size
});

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && !e.shiftKey) {
    e.preventDefault();
    const targets = selected.size ? [...selected] : anchorFile ? [anchorFile] : [];
    if (targets.length) void window.tinyshot.browserCopy(targets);
  }
});

void (async () => {
  rootPath = await window.tinyshot.browserRoot();
  const nodes = (await window.tinyshot.browserTree()) as unknown as TreeNode[];
  await loadTree(new Set(nodes.map((n) => n.path))); // top-level folders expanded
  void loadGrid();
})();
