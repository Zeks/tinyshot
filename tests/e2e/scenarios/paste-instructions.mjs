import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds, key, hotkey, wait } from '../harness.mjs';

export default async function () {
  // 1. Base-only copy (nothing selected): paste must demote the copied
  //    base to a 'paste' node resolved by reference, never a second 'base'.
  const ed = await captureAndOpen(300, 300, 700, 500);
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  ed.ws.close();

  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  await key(ed2)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed2), ['base', 'paste'], 'copied base must be demoted to paste');
  ed2.ws.close();

  // 2. Selected-rect copy: paste must rebuild the rect as a rect, not pixels.
  hotkey();
  await wait(3000);
  const ed3 = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed3)('KeyR', 50, 50, 150, 110);
  await wait(900);
  await key(ed3)({ key: 'c', code: 'KeyC', ctrlKey: true }); // rect only (selected)
  await wait(500);
  ed3.ws.close();

  hotkey();
  await wait(3000);
  const ed4 = await captureAndOpen(300, 300, 700, 500);
  await key(ed4)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed4), ['base', 'rect'], 'rect paste must rebuild draw instructions');
  ed4.ws.close();
}
