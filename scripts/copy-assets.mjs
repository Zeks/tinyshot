import { cpSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

function copyDir(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    const from = join(src, entry);
    const to = join(dest, entry);
    if (statSync(from).isDirectory()) copyDir(from, to);
    else if (/\.(html|css)$/.test(entry)) cpSync(from, to);
  }
}

copyDir('src/renderer', 'dist/renderer');
// Konva UMD global for the editor (loaded via <script src="konva.js">).
cpSync('node_modules/konva/konva.js', 'dist/renderer/editor/konva.js');
console.log('assets copied');
