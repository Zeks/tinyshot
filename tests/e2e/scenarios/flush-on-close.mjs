import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds, launch, kill, hotkey, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  const stem = await ed.evalJs("document.getElementById('fileName').textContent");
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  // Close immediately, inside the 500ms auto-save debounce: only the
  // close-flush handshake can save the rect before the window dies.
  await ed.evalJs("window.tinyshot.closeEditor(); 'closing'");
  ed.ws.close();
  await wait(3000);

  kill();
  launch();
  await wait(10000);
  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith('${stem}')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'opened'`);
  await wait(1500);
  assert.deepEqual(await kinds(ed2), ['base', 'rect'], 'closing the editor must flush the pending save');
  ed2.ws.close();
}
