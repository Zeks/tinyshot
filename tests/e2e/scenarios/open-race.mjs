import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds, hotkey, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  const stemA = await ed.evalJs("document.getElementById('fileName').textContent");
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(900); // let the rect persist so A's restore is a real async rebuild
  ed.ws.close();

  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500); // file B, fresh
  const stemB = await ed2.evalJs("document.getElementById('fileName').textContent");
  assert.notEqual(stemA, stemB, 'second capture must get a distinct filename');
  // Click A then B synchronously: the last click must win, not whichever
  // restore finishes last.
  await ed2.evalJs(`(() => { const open = (s) => [...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(s)).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); open('${stemA}'); open('${stemB}'); return 'opened'; })()`);
  await wait(1500);
  assert.equal(await ed2.evalJs("document.getElementById('fileName').textContent"), stemB, 'last flow click must win');
  assert.deepEqual(await kinds(ed2), ['base'], 'B must show, not the slower A restore');
  ed2.ws.close();
}
