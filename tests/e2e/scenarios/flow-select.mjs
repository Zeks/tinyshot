import assert from 'node:assert';
import { captureAndOpen, hotkey, key, kinds, wait } from '../harness.mjs';

export default async function () {
  // Two captures so the flow has two thumbnails to select between.
  const ed1 = await captureAndOpen(300, 300, 700, 500);
  await wait(1000);
  ed1.ws.close();
  hotkey();
  await wait(3000);
  const ed = await captureAndOpen(300, 300, 700, 500);
  await wait(1500);
  const count = await ed.evalJs("document.querySelectorAll('#flow img').length");
  assert.ok(count >= 2, `flow must show >=2 thumbnails, got ${count}`);

  // Clicking a flow thumbnail selects it (blue) without opening it.
  const before = await ed.evalJs("document.getElementById('fileName').textContent");
  await ed.evalJs("document.querySelectorAll('#flow img')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); 'clicked'");
  await wait(300);
  assert.equal(await ed.evalJs("document.getElementById('fileName').textContent"), before, 'click must only select, not open');
  assert.equal(await ed.evalJs("document.querySelectorAll('#flow img')[1].classList.contains('selected')"), true, 'clicked thumbnail must be selected');

  // Ctrl+C copies the selected thumbnail as a ref paste.
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  ed.ws.close();

  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  await key(ed2)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed2), ['base', 'paste'], 'flow Ctrl+C must paste as a ref paste');

  // Enter opens the selected flow thumbnail.
  const targetTitle = await ed2.evalJs("(() => { const imgs = [...document.querySelectorAll('#flow img')]; const target = imgs.find(i => !i.title.endsWith(document.getElementById('fileName').textContent)) || imgs[0]; target.dispatchEvent(new MouseEvent('click', { bubbles: true })); return target.title; })()");
  await wait(300);
  await key(ed2)({ key: 'Enter', code: 'Enter' });
  await wait(1500);
  const opened = await ed2.evalJs("document.getElementById('fileName').textContent");
  assert.equal(opened, targetTitle.split(/[\\\\/]/).pop(), 'Enter must open the selected flow thumbnail');
  ed2.ws.close();
}
