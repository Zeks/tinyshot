import assert from 'node:assert';
import { captureAndOpen, hotkey, kinds, wait } from '../harness.mjs';

// Bug: toggling a draw tool kills node dragging (setTool sets
// draggable(false) on the nodes present at toggle time), but switching
// canvases destroys and rebuilds every node with draggable:true, so the
// kill did not survive the switch: a drag from inside the screenshot both
// drew an arrow and dragged the screenshot. The kill must be re-applied
// when a node is born (rebuild / loadBaseImage), not only at toggle time.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const stemA = await ed.evalJs("document.title.split(' — ').pop()");
  await ed.evalJs(`document.querySelector('[data-tool="arrow"]').click(); 'clicked'`);
  await wait(300);
  const baseState = (c) => c.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); return { draggable: b.draggable(), x: b.x(), y: b.y(), scale: s.scaleX() }; })())`);
  assert.equal(JSON.parse(await baseState(ed)).draggable, false, 'arrow tool must kill base dragging on the first canvas');

  // Second capture: a fresh editor whose flow contains both items.
  ed.ws.close();
  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  const stemB = await ed2.evalJs("document.title.split(' — ').pop()");
  assert.notEqual(stemA, stemB, 'need two distinct captures');
  assert.equal(JSON.parse(await baseState(ed2)).draggable, false, 'arrow tool must still kill base dragging on the second canvas (loadBaseImage path)');

  // Switch back to A: restore() rebuilds its nodes.
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stemA)}))?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'opened'`);
  await wait(1500);
  const before = JSON.parse(await baseState(ed2));
  assert.equal(before.draggable, false, 'arrow tool must still kill base dragging after switching back (rebuild path)');

  // Drag starting inside the screenshot: must draw an arrow only, not move the base.
  const rc = JSON.parse(await ed2.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.container().firstElementChild.getBoundingClientRect(); return { left: r.left, top: r.top }; })())"));
  const sx = rc.left + (before.x + 50) * before.scale;
  const sy = rc.top + (before.y + 50) * before.scale;
  const ev = (type, x, y) => ed2.evalJs(`window.tinyshotStage.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true })); 'x'`);
  await ev('mousedown', sx, sy);
  for (const step of [1, 2, 3]) { await ev('mousemove', sx + step * 40, sy + step * 30); await wait(100); }
  await ev('mouseup', sx + 120, sy + 90);
  await wait(400);
  assert.deepEqual(await kinds(ed2), ['base', 'arrow'], 'drag from inside the screenshot must draw an arrow');
  const after = JSON.parse(await baseState(ed2));
  assert.ok(Math.abs(after.x - before.x) <= 1 && Math.abs(after.y - before.y) <= 1, `base must not drag while drawing, got [${after.x}, ${after.y}] vs [${before.x}, ${before.y}]`);
  ed2.ws.close();
}
