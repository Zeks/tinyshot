import assert from 'node:assert';
import { captureAndOpen, hotkey, stageDrag, wait } from '../harness.mjs';

// Zoom out, draw an arrow, drag the screenshot right so the canvas grows,
// switch to another flow item and back: the arrow and screenshot must keep
// their relative positions.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const stemA = await ed.evalJs("document.title.split(' — ').pop()");

  const ev = (type, x, y) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().firstElementChild.getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: rc.left + ${x}, clientY: rc.top + ${y}, bubbles: true, cancelable: true })); return 'x'; })()`);
  const nodes = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const pick = (k) => s.getLayers()[0].children.find(n => n.tinyshotKind === k); const b = pick('base'); const a = pick('arrow'); return { scale: s.scaleX(), stageW: s.width(), stageH: s.height(), base: b ? [b.x(), b.y()] : null, arrow: a ? [a.x(), a.y()] : null }; })())`);

  // Zoom out (Ctrl+wheel down, 3x).
  const rc = JSON.parse(await ed.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.container().firstElementChild.getBoundingClientRect(); return { left: r.left, top: r.top }; })())"));
  for (let i = 0; i < 3; i++) {
    await ed.evalJs(`document.getElementById('canvasWrap').dispatchEvent(new WheelEvent('wheel', { clientX: ${rc.left + 200}, clientY: ${rc.top + 150}, deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true })); 'wheel'`);
    await wait(150);
  }
  // Draw an arrow (container px; unzoomed to stage coords by the draw tool).
  await stageDrag(ed)('KeyA', 100, 80, 200, 140);
  await wait(400);
  let n = JSON.parse(await nodes());
  assert.ok(n.arrow, `arrow must be drawn, got ${JSON.stringify(n)}`);
  assert.ok(n.scale < 1, `must be zoomed out, got ${n.scale}`);

  // Drag the base right, in steps, past the stage edge so it grows.
  const gx = n.base[0] * n.scale + 100 * n.scale;
  const gy = n.base[1] * n.scale + 50 * n.scale;
  await ev('mousedown', gx, gy);
  for (let step = 1; step <= 5; step++) {
    await ev('mousemove', gx + step * 200, gy);
    await wait(150);
  }
  await ev('mouseup', gx + 1000, gy);
  await wait(900); // autosave debounce: persist the grown canvas + arrow
  const before = JSON.parse(await nodes());
  assert.ok(before.stageW > 1500, `dragging the base right must grow the canvas past 1500, got ${before.stageW}`);
  const relBefore = [before.arrow[0] - before.base[0], before.arrow[1] - before.base[1]];

  // Second capture: a fresh editor whose flow contains both items.
  ed.ws.close();
  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  const stemB = await ed2.evalJs("document.title.split(' — ').pop()");
  assert.notEqual(stemA, stemB, 'need two distinct captures');
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stemA)}))?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'opened'`);
  await wait(1500);
  const after = JSON.parse(await ed2.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const pick = (k) => s.getLayers()[0].children.find(n => n.tinyshotKind === k); const b = pick('base'); const a = pick('arrow'); return { base: b ? [b.x(), b.y()] : null, arrow: a ? [a.x(), a.y()] : null }; })())`));
  assert.ok(after.arrow, `arrow must survive the switch back, got ${JSON.stringify(after)}`);
  const relAfter = [after.arrow[0] - after.base[0], after.arrow[1] - after.base[1]];
  assert.ok(Math.abs(relAfter[0] - relBefore[0]) <= 1 && Math.abs(relAfter[1] - relBefore[1]) <= 1, `arrow/screenshot relative position must be preserved, got ${JSON.stringify(relAfter)} vs ${JSON.stringify(relBefore)}`);
  ed2.ws.close();
}
