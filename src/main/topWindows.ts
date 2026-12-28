import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Rect } from '../shared/geometry';

export interface TopWindow extends Rect {
  title: string;
}

// Precompiled C# helper (build/TopWindows.exe, made by
// scripts/make-topwindows.mjs): EnumWindows topmost-first, physical px
// converted to virtual-screen DIP with each window's own DPI. No
// PowerShell at runtime — Add-Type trips Kaspersky PDM (Q78).
export function listTopWindows(): Promise<TopWindow[]> {
  // Packaged: extraResources puts it in resources/ (an exe cannot run from
  // inside app.asar). Dev: build/ at the repo root.
  const packaged = path.join(process.resourcesPath ?? '', 'TopWindows.exe');
  const exe = fs.existsSync(packaged) ? packaged : path.join(__dirname, '..', '..', 'build', 'TopWindows.exe');
  return new Promise((resolve) => {
    execFile(exe, [String(process.pid)], { timeout: 8000 }, (err, stdout) => {
      if (err) return resolve([]);
      try {
        const parsed = JSON.parse(stdout.trim());
        const arr = Array.isArray(parsed) ? parsed : [];
        resolve(arr.filter((w) => typeof w?.x === 'number' && w.width > 0 && w.height > 0)
          .map((w) => ({ x: w.x, y: w.y, width: w.width, height: w.height, title: String(w.title ?? '') })));
      } catch {
        resolve([]);
      }
    });
  });
}
