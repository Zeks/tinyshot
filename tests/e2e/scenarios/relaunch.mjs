import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds, launch, kill, hotkey, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(900); // auto-save debounce (500ms) must write PNG + scene JSON
  const stem = await ed.evalJs("document.getElementById('fileName').textContent");
  const file = await ed.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith('${stem}')).title`);
  const scene = JSON.parse(await ed.evalJs(`window.tinyshot.readScene(${JSON.stringify(file)})`));
  assert.equal(scene.format, 2, 'scene must carry the current envelope format');
  assert.match(scene.appVersion, /^\d+\.\d+\.\d+$/, 'scene must carry the writing app semver');
  assert.ok(scene.savedAt, 'scene must carry a savedAt timestamp');
  assert.deepEqual(scene.items.map((i) => i.kind), ['base', 'rect'], 'scene JSON must be persisted beside the canvas');
  ed.ws.close();

  // Relaunch: a fresh capture opens a new editor; reopen the old file via the flow.
  kill();
  launch();
  await wait(10000);
  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith('${stem}')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'opened'`);
  await wait(1500);
  assert.deepEqual(await kinds(ed2), ['base', 'rect'], 'relaunch must rebuild separate nodes, not one flattened base');
  const rect = JSON.parse(await ed2.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.getLayers()[0].children.find(n => n.tinyshotKind === 'rect'); return { x: r.x(), y: r.y(), width: r.width(), height: r.height(), draggable: r.draggable() }; })())"));
  assert.deepEqual(rect, { x: 50, y: 50, width: 100, height: 60, draggable: true }, 'rect must survive relaunch at its drawn position, still draggable');
  ed2.ws.close();
}
