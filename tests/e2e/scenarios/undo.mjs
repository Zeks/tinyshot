import assert from 'node:assert';
import { captureAndOpen, stageDrag, key, kinds, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  assert.deepEqual(await kinds(ed), ['base']);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(400);
  assert.deepEqual(await kinds(ed), ['base', 'rect']);
  await key(ed)({ key: 'з', code: 'KeyZ', ctrlKey: true });
  await wait(800);
  assert.deepEqual(await kinds(ed), ['base'], 'undo must remove the rect');
  await key(ed)({ key: 'З', code: 'KeyZ', ctrlKey: true, shiftKey: true });
  await wait(800);
  assert.deepEqual(await kinds(ed), ['base', 'rect'], 'redo must restore the rect');
  ed.ws.close();
}
