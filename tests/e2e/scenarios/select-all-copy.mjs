import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds, key, hotkey, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(900);
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true }); // rect only
  await wait(500);
  for (let i = 0; i < 2; i++) { await key(ed)({ key: 'v', code: 'KeyV', ctrlKey: true }); await wait(1200); }
  assert.deepEqual(await kinds(ed), ['base', 'rect', 'rect', 'rect'], 'two pastes landed');
  // Record a flow-thumb selection (Ctrl+click selects without opening).
  await ed.evalJs(`document.querySelector('#flow img')?.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true })); 'flow'`);
  await wait(300);
  assert.equal(await ed.evalJs(`document.querySelectorAll('#flow img.selected').length`), 1, 'flow thumb recorded');
  // Ctrl+A selects everything on the canvas and drops the flow selection.
  await key(ed)({ key: 'a', code: 'KeyA', ctrlKey: true });
  await wait(300);
  assert.equal(await ed.evalJs(`document.querySelectorAll('#flow img.selected').length`), 0, 'Ctrl+A clears flow selection');
  assert.equal(await ed.evalJs(`window.tinyshotStage.getLayers()[0].children.find(n => n.constructor.name === 'Transformer').nodes().length`), 4, 'Ctrl+A selects all canvas nodes');
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  ed.ws.close();

  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  await key(ed2)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed2), ['base', 'paste', 'rect', 'rect', 'rect'], 'Ctrl+A + Ctrl+C copies whole canvas, not the original file');
  ed2.ws.close();
}
