import assert from 'node:assert';
import { captureAndOpen, baseSize } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  assert.deepEqual(await baseSize(ed), [400, 200]);
  ed.ws.close();
}
