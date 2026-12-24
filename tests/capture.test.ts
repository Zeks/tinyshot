import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { flowFreshness, listRecent } from '../src/main/capture';
import { canvasPathFor, scenePathFor } from '../src/shared/naming';

const roots: string[] = [];
afterEach(() => { for (const r of roots.splice(0)) fs.rmSync(r, { recursive: true, force: true }); });

function fixture(): { root: string; state: { settings: { targetFolder: string } } } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyshot-capture-'));
  roots.push(root);
  return { root, state: { settings: { targetFolder: root } } };
}

const OLD = new Date('2025-01-01T00:00:00');
const NEW = new Date('2026-12-24T00:00:00');

function shot(root: string, dateFolder: string, name: string, mtime: Date): string {
  const dir = path.join(root, 'screenshots', dateFolder);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, 'png');
  fs.utimesSync(file, mtime, mtime);
  return file;
}

describe('listRecent flow freshness', () => {
  it('orders unedited screenshots by original mtime', () => {
    const { root, state } = fixture();
    const old = shot(root, '20250101', '20250101_000000.png', OLD);
    const fresh = shot(root, '20261224', '20261224_000000.png', NEW);
    expect(listRecent(state as never, 100)).toEqual([fresh, old]);
  });

  it('lifts an edited old screenshot above newer unedited ones', () => {
    const { root, state } = fixture();
    const old = shot(root, '20250101', '20250101_000000.png', OLD);
    const fresh = shot(root, '20261224', '20261224_000000.png', NEW);
    // Editing writes only the canvas files, never the original.
    const canvas = canvasPathFor(old);
    fs.mkdirSync(path.dirname(canvas), { recursive: true });
    fs.writeFileSync(canvas, 'png');
    fs.utimesSync(canvas, NEW, NEW);
    expect(listRecent(state as never, 100)).toEqual([old, fresh]);
  });

  it('includes legacy flat files directly in the target folder, ordered by canvas freshness', () => {
    const { root, state } = fixture();
    const flat = path.join(root, 'Screenshot 2025-06-20 004121.png');
    fs.writeFileSync(flat, 'png');
    fs.utimesSync(flat, OLD, OLD);
    const fresh = shot(root, '20261224', '20261224_000000.png', NEW);
    expect(listRecent(state as never, 100)).toEqual([fresh, flat]);
    const canvas = canvasPathFor(flat);
    fs.mkdirSync(path.dirname(canvas), { recursive: true });
    fs.writeFileSync(canvas, 'png');
    fs.utimesSync(canvas, new Date(NEW.getTime() + 1000), new Date(NEW.getTime() + 1000));
    expect(listRecent(state as never, 100)).toEqual([flat, fresh]);
  });

  it('flowFreshness prefers the scene JSON when it is newest', () => {
    const { root } = fixture();
    const old = shot(root, '20250101', '20250101_000000.png', OLD);
    const scene = scenePathFor(old);
    fs.mkdirSync(path.dirname(scene), { recursive: true });
    fs.writeFileSync(scene, '{}');
    fs.utimesSync(scene, NEW, NEW);
    expect(flowFreshness(old)).toBe(NEW.getTime());
  });
});
