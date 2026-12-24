import assert from 'node:assert';
import { captureAndOpen, kinds, stageDrag, wait } from '../harness.mjs';

// The text box keeps the dragged width (text wraps there) but grows
// vertically as the user types: wrapped lines and Shift+Enter newlines
// push its height up. Plain Enter commits; Shift+Enter does not.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  await stageDrag(ed)('KeyT', 200, 500, 350, 540); // 150x40 box
  await wait(300);

  const setText = async (value) => JSON.parse(await ed.evalJs(`(() => { const ta = document.querySelector('.textEdit'); if (!ta) return JSON.stringify({ height: -1, width: -1 }); ta.value = ${JSON.stringify(value)}; ta.dispatchEvent(new Event('input', { bubbles: true })); const r = ta.getBoundingClientRect(); return JSON.stringify({ height: r.height, width: r.width }); })()`));
  const initial = await setText('hi');
  assert.ok(initial.height > 0, `textarea must appear after the text drag: ${JSON.stringify(initial)}`);

  // Long single line wraps at the dragged width: height grows, width stays.
  const wrapped = await setText('a'.repeat(40));
  assert.ok(wrapped.height > initial.height + 10, `typing past the width must grow the box vertically: ${JSON.stringify(initial)} -> ${JSON.stringify(wrapped)}`);
  assert.ok(Math.abs(wrapped.width - initial.width) < 1, `width must stay the dragged width: ${JSON.stringify(initial)} -> ${JSON.stringify(wrapped)}`);

  // Commit the wrapped text (Enter), then start a fresh edit for Shift+Enter.
  await ed.evalJs(`document.querySelector('.textEdit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 'enter'`);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'text'], 'Enter must commit the wrapped text');
  await stageDrag(ed)('KeyT', 200, 500, 350, 540);
  await wait(300);

  const oneLine = await setText('line one');
  await ed.evalJs(`(() => { const ta = document.querySelector('.textEdit'); ta.value = 'line one\\nline two'; ta.dispatchEvent(new Event('input', { bubbles: true })); return 'shift-enter'; })()`);
  await wait(100);
  const twoLines = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const ta = document.querySelector('.textEdit'); const r = ta.getBoundingClientRect(); return { height: r.height, value: ta.value }; })())`));
  assert.ok(twoLines.height > oneLine.height + 10, `Shift+Enter must grow the box: ${JSON.stringify(oneLine)} -> ${JSON.stringify(twoLines)}`);
  assert.deepEqual(await kinds(ed), ['base', 'text'], 'Shift+Enter must not commit');

  // Plain Enter commits the two-line text as one node, taller than one line.
  await ed.evalJs(`document.querySelector('.textEdit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 'enter'`);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'text', 'text'], 'Enter must commit the second text');
  const node = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const ns = window.tinyshotStage.getLayers()[0].children.filter(x => x.tinyshotKind === 'text'); const n = ns[ns.length - 1]; return { text: n.text(), height: n.height(), fontSize: n.fontSize() }; })())`));
  assert.equal(node.text, 'line one\nline two', `committed text must keep the newline: ${JSON.stringify(node)}`);
  assert.ok(node.height >= node.fontSize * 1.5, `committed node must span two lines: ${JSON.stringify(node)}`);
  ed.ws.close();
}
