import assert from 'node:assert';
import { captureAndOpen, kinds, stageDrag, wait } from '../harness.mjs';

// The text box grows HORIZONTALLY as the user types: width follows the
// longest line (text never wraps) from the dragged right edge. Height only
// grows when Shift+Enter adds lines. Plain Enter commits; Shift+Enter does not.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  await stageDrag(ed)('KeyT', 200, 500, 350, 540); // 150x40 box
  await wait(300);

  const setText = async (value) => JSON.parse(await ed.evalJs(`(() => { const ta = document.querySelector('.textEdit'); if (!ta) return JSON.stringify({ height: -1, width: -1, left: -1, right: -1 }); ta.value = ${JSON.stringify(value)}; ta.dispatchEvent(new Event('input', { bubbles: true })); const r = ta.getBoundingClientRect(); return JSON.stringify({ height: r.height, width: r.width, left: r.left, right: r.right }); })()`));
  const initial = await setText('hi');
  assert.ok(initial.height > 0, `textarea must appear after the text drag: ${JSON.stringify(initial)}`);

  // A long single line grows the width; height and right edge stay put.
  const long = await setText('a'.repeat(40));
  assert.ok(long.width > initial.width + 100, `typing past the width must grow the box horizontally: ${JSON.stringify(initial)} -> ${JSON.stringify(long)}`);
  assert.ok(Math.abs(long.height - initial.height) < 1, `a single line must not grow vertically: ${JSON.stringify(initial)} -> ${JSON.stringify(long)}`);
  assert.ok(Math.abs(long.right - initial.right) < 1, `growth must extend leftwards from the right edge: ${JSON.stringify(initial)} -> ${JSON.stringify(long)}`);

  // Commit the long text (Enter): one line, grown width, no wrap.
  await ed.evalJs(`document.querySelector('.textEdit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 'enter'`);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'text'], 'Enter must commit the long text');
  const first = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const n = window.tinyshotStage.getLayers()[0].children.find(x => x.tinyshotKind === 'text'); return { text: n.text(), width: n.width(), height: n.height(), fontSize: n.fontSize(), x: n.x() }; })())`));
  assert.equal(first.text, 'a'.repeat(40), `committed text must be intact: ${JSON.stringify(first)}`);
  assert.ok(first.width > 150, `committed node must keep the grown width, not re-wrap at 150: ${JSON.stringify(first)}`);
  assert.ok(first.height < first.fontSize * 1.5, `committed node must be one line: ${JSON.stringify(first)}`);

  // Fresh edit: Shift+Enter grows height, width stays the dragged minimum.
  await stageDrag(ed)('KeyT', 200, 500, 350, 540);
  await wait(300);
  const oneLine = await setText('line one');
  await ed.evalJs(`(() => { const ta = document.querySelector('.textEdit'); ta.value = 'line one\\nline two'; ta.dispatchEvent(new Event('input', { bubbles: true })); return 'shift-enter'; })()`);
  await wait(100);
  const twoLines = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const ta = document.querySelector('.textEdit'); const r = ta.getBoundingClientRect(); return { height: r.height, width: r.width, value: ta.value }; })())`));
  assert.ok(twoLines.height > oneLine.height + 10, `Shift+Enter must grow the box vertically: ${JSON.stringify(oneLine)} -> ${JSON.stringify(twoLines)}`);
  assert.ok(Math.abs(twoLines.width - oneLine.width) < 1, `short lines must not grow the width: ${JSON.stringify(oneLine)} -> ${JSON.stringify(twoLines)}`);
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
