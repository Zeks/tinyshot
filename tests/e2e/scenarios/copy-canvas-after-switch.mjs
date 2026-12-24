import assert from 'node:assert';
import { captureAndOpen, hotkey, stageDrag, kinds, key, wait } from '../harness.mjs';

// Copy must copy the CANVAS (screenshot + arrows), not the pristine
// screenshot. Draw two arrows on A, switch to B and back, then:
//  1. Ctrl+C on the reopened A (a plain flow click must not leave a flow
//     selection hijacking Ctrl+C),
//  2. Ctrl+C with A Ctrl+click-selected in the flow while B is open,
//  3. context-menu Copy on A while B is open,
//  4. context-menu "Copy original" on A (the only original-only copy).
// Each paste lands on B as a demoted paste + the two arrows.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const stemA = await ed.evalJs("document.title.split(' — ').pop()");
  await stageDrag(ed)('KeyA', 600, 600, 700, 650);
  await wait(400);
  await stageDrag(ed)('KeyA', 600, 720, 700, 770);
  await wait(900); // autosave debounce: persist arrows + canvas
  assert.deepEqual(await kinds(ed), ['base', 'arrow', 'arrow'], 'two arrows drawn on A');
  ed.ws.close();

  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  const stemB = await ed2.evalJs("document.title.split(' — ').pop()");
  assert.notEqual(stemA, stemB, 'need two distinct captures');
  const openFlow = (stem) => ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stem)}))?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'opened'`);
  const paste = async () => { await key(ed2)({ key: 'v', code: 'KeyV', ctrlKey: true }); await wait(1500); };
  const clickMenu = (label) => ed2.evalJs(`[...document.querySelectorAll('.flowMenu button')].find((b) => b.textContent.startsWith(${JSON.stringify(label)}))?.click(); 'menu'`);

  // 1. Switch back to A with a plain click, then Ctrl+C.
  await openFlow(stemA);
  await wait(1200);
  assert.deepEqual(await kinds(ed2), ['base', 'arrow', 'arrow'], 'switching back restores the arrows');
  assert.equal(await ed2.evalJs(`document.querySelectorAll('#flow img.selected').length`), 0, 'opening must drop the flow selection');
  await key(ed2)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  await openFlow(stemB);
  await wait(1200);
  await paste();
  assert.deepEqual(await kinds(ed2), ['base', 'paste', 'arrow', 'arrow'], 'Ctrl+C after switching back must copy the canvas, not the screenshot');

  // 2. Ctrl+click A in the flow (select only), Ctrl+C, paste on B.
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stemA)}))?.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true })); 'selected'`);
  await wait(300);
  await key(ed2)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(800);
  await paste();
  assert.deepEqual(await kinds(ed2), ['base', 'paste', 'arrow', 'arrow', 'paste', 'arrow', 'arrow'], 'flow Ctrl+C must copy the canvas');

  // 3. Context-menu Copy on A.
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stemA)}))?.dispatchEvent(new MouseEvent('contextmenu', { clientX: 100, clientY: 100, bubbles: true, cancelable: true })); 'menu'`);
  await wait(300);
  await clickMenu('Copy');
  await wait(800);
  await paste();
  assert.deepEqual(await kinds(ed2), ['base', 'paste', 'arrow', 'arrow', 'paste', 'arrow', 'arrow', 'paste', 'arrow', 'arrow'], 'context-menu Copy must copy the canvas');

  // 4. Context-menu "Copy original" is the only original-only copy.
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stemA)}))?.dispatchEvent(new MouseEvent('contextmenu', { clientX: 100, clientY: 100, bubbles: true, cancelable: true })); 'menu'`);
  await wait(300);
  await clickMenu('Copy original');
  await wait(800);
  await paste();
  assert.deepEqual(await kinds(ed2), ['base', 'paste', 'arrow', 'arrow', 'paste', 'arrow', 'arrow', 'paste', 'arrow', 'arrow', 'paste'], '"Copy original" must copy only the screenshot');
  ed2.ws.close();
}
