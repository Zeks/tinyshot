import assert from 'node:assert';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { captureAndOpen, kinds, stageDrag, wait } from '../harness.mjs';

// Flow right-click "Flatten copy" writes a pixel-only PNG of the current
// canvas (Q75) under flattened/, mirroring the source subfolders and file
// name. The arrow is drawn but the 500ms autosave has not fired yet, so
// the copy must flush the live canvas first: the flattened bytes must
// equal the _canvas.png bytes (arrow baked in), not the original.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  await stageDrag(ed)('KeyA', 600, 600, 700, 650);
  await wait(400);
  assert.deepEqual(await kinds(ed), ['base', 'arrow'], 'arrow drawn before flattening');

  const file = await ed.evalJs("document.querySelector('#flow img').title");
  const settings = JSON.parse(await ed.evalJs("(async () => JSON.stringify(await window.tinyshot.getSettings()))()"));
  const flattened = path.join(settings.targetFolder, 'flattened', path.relative(settings.targetFolder, file));
  const canvas = path.join(settings.targetFolder, 'canvases', path.basename(path.dirname(file)), `${path.basename(file, '.png')}_canvas.png`);
  assert.equal(fs.existsSync(flattened), false, 'no flattened copy yet');

  await ed.evalJs(`document.querySelector('#flow img').dispatchEvent(new MouseEvent('contextmenu', { clientX: 100, clientY: 100, bubbles: true, cancelable: true })); 'menu'`);
  await wait(300);
  const menu = JSON.parse(await ed.evalJs("(async () => JSON.stringify(await window.tinyshot.lastContextMenu()))()"));
  assert.ok(menu.labels.some((l) => l.startsWith('Flatten copy')), `flow menu must offer Flatten copy: ${menu.labels}`);
  await ed.evalJs(`window.tinyshot.activateMenuItem('Flatten copy'); 'flattened'`);
  await wait(600);

  assert.equal(fs.existsSync(flattened), true, `flattened copy must exist at ${flattened}`);
  assert.ok(fs.readFileSync(flattened).equals(fs.readFileSync(canvas)), 'flattened copy must be the live canvas pixels, not the stale/original ones');
  assert.ok(!fs.readFileSync(flattened).equals(fs.readFileSync(file)), 'flattened copy must bake the arrow in');
  // The copy's folder must be revealed in Explorer (showItemInFolder):
  // an Explorer window titled with the copy's date folder appears.
  const folder = path.basename(path.dirname(flattened));
  let revealed = false;
  for (let i = 0; i < 20 && !revealed; i++) {
    try {
      revealed = execSync(`Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*${folder}*' } | Measure-Object | Select-Object -ExpandProperty Count`, { shell: 'powershell.exe' }).toString().trim() !== '0';
    } catch { /* no Explorer window yet */ }
    if (!revealed) await wait(250);
  }
  assert.equal(revealed, true, `Explorer must open the flattened folder (${folder}) with the copy selected`);
  ed.ws.close();
}
