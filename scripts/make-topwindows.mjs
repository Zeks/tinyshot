import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const windir = process.env.WINDIR ?? 'C:\\Windows';
const candidates = [
  path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
];
const csc = candidates.find((p) => existsSync(p));
if (!csc) {
  console.warn('csc.exe not found; TopWindows.exe not built (hover-snap disabled)');
  process.exit(0);
}
execFileSync(csc, ['/nologo', '/target:exe', `/out:${path.join(root, 'build', 'TopWindows.exe')}`, path.join(root, 'build', 'TopWindows.cs')], { stdio: 'inherit' });
console.log('TopWindows.exe built');
