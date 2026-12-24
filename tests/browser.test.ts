import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTree, listPngs } from '../src/main/browser';

const roots: string[] = [];
function fixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyshot-browser-'));
  roots.push(root);
  const mk = (rel: string): void => {
    const dir = path.join(root, rel);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '20261223_150405.png'), 'png');
    fs.writeFileSync(path.join(dir, '20261223_150406.png'), 'png');
    fs.writeFileSync(path.join(dir, '20261223_150405_canvas.json'), '{}');
  };
  mk(path.join('screenshots', '20261223'));
  mk(path.join('uploads', '20261223'));
  mk(path.join('scrap', 'screenshots', '20261223'));
  mk(path.join('canvases', '20261223')); // pruned: edited canvases, not sources
  fs.mkdirSync(path.join(root, 'temp'), { recursive: true });
  fs.writeFileSync(path.join(root, 'temp', 'x_canvas.json'), '{}');
  fs.mkdirSync(path.join(root, 'screenshots', '20261222'), { recursive: true }); // empty: pruned
  return root;
}
afterEach(() => roots.splice(0).forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

describe('buildTree', () => {
  it('lists PNG-bearing folders only, counts recursively, prunes canvases/temp/empty', () => {
    const root = fixture();
    const tree = buildTree(root);
    expect(tree.map((n) => n.name)).toEqual(['scrap', 'screenshots', 'uploads']);
    const shots = tree.find((n) => n.name === 'screenshots')!;
    expect(shots.count).toBe(2);
    expect(shots.children.map((c) => c.name)).toEqual(['20261223']);
    expect(tree.find((n) => n.name === 'scrap')!.count).toBe(2);
    expect(JSON.stringify(tree)).not.toContain('canvases');
    expect(JSON.stringify(tree)).not.toContain('temp');
  });
  it('is empty for a missing root', () => {
    expect(buildTree(path.join(os.tmpdir(), 'tinyshot-nope-xyz'))).toEqual([]);
  });
});

describe('listPngs', () => {
  it('is recursive, PNG-only, newest first', () => {
    const root = fixture();
    const files = listPngs(path.join(root, 'screenshots'));
    expect(files.map((f) => path.basename(f))).toEqual(['20261223_150406.png', '20261223_150405.png']);
    expect(files.every((f) => f.endsWith('.png'))).toBe(true);
  });
});
