import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { captureAndOpen, stageDrag, wait } from '../harness.mjs';

// The settings folder is whatever the app was last pointed at; derive the
// root from the target itself (<root>/screenshots/<date>/<stem>.png).
const rootFor = (file) => path.dirname(path.dirname(path.dirname(file)));

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110); // ensure a _canvas.png exists (auto-save)
  await wait(900);
  const before = JSON.parse(await ed.evalJs("JSON.stringify([...document.querySelectorAll('#flow img')].map(i => i.title))"));
  assert.ok(before.length >= 2, `need >=2 flow items, got ${before.length}`);
  const target = before[1];
  const stem = path.basename(target, '.png');
  const date = path.basename(path.dirname(target));
  // Open the target and draw on it so its _canvas.png exists (order-independent:
  // the previous scenario's capture may never have been edited).
  await ed.evalJs(`[...document.querySelectorAll('#flow img')].find(i => i.title === ${JSON.stringify(target)}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'opened'`);
  await wait(1500);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(900);
  await ed.evalJs(`[...document.querySelectorAll('#flow img')].find(i => i.title === ${JSON.stringify(target)}).dispatchEvent(new MouseEvent('contextmenu', { clientX: 10, clientY: 10, bubbles: true })); 'menu'`);
  await wait(300);
  await ed.evalJs("window.tinyshot.activateMenuItem('Delete…'); 'delete'");
  await wait(800);
  assert.equal(fs.existsSync(target), false, 'screenshot must leave screenshots/');
  assert.equal(fs.existsSync(path.join(rootFor(target), 'scrap', 'screenshots', date, `${stem}.png`)), true, 'screenshot must land in scrap/screenshots/');
  assert.equal(fs.existsSync(path.join(rootFor(target), 'scrap', 'canvases', date, `${stem}_canvas.png`)), true, 'canvas must land in scrap/canvases/');
  const after = JSON.parse(await ed.evalJs("JSON.stringify([...document.querySelectorAll('#flow img')].map(i => i.title))"));
  assert.ok(!after.includes(target), 'deleted item must disappear from the flow');
  assert.ok(after.length <= before.length, 'flow must not grow after a delete');
  ed.ws.close();
}
