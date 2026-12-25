import fs from 'node:fs';
import path from 'node:path';

/** One folder in the browser tree (directories only; files live in the grid). */
export interface BrowserTreeNode {
  name: string;
  path: string;
  /** PNGs under this folder, recursively. */
  count: number;
  children: BrowserTreeNode[];
}

// flattened/ is a manual pixel backup (Q75), not live content: never browse it.
const PRUNED = new Set(['canvases', 'temp', 'flattened']);

function walk(dir: string): BrowserTreeNode[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const nodes: BrowserTreeNode[] = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isDirectory() || PRUNED.has(e.name)) continue;
    const full = path.join(dir, e.name);
    const children = walk(full);
    const count = children.reduce((sum, c) => sum + c.count, 0) + pngCountDirect(full);
    if (count > 0) nodes.push({ name: e.name, path: full, count, children });
  }
  return nodes;
}

function pngCountDirect(dir: string): number {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.png')).length;
  } catch {
    return 0;
  }
}

/** Folder tree under the target folder, PNG-bearing dirs only (no canvases/temp, no files). */
export function buildTree(targetFolder: string): BrowserTreeNode[] {
  return walk(targetFolder);
}

/** Every PNG under `dir`, recursively, newest first (filenames are timestamped). */
export function listPngs(dir: string): string[] {
  const out: string[] = [];
  const rec = (d: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory() && !PRUNED.has(e.name)) rec(full);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.png')) out.push(full);
    }
  };
  rec(dir);
  return out.sort((a, b) => path.basename(b).localeCompare(path.basename(a)));
}
