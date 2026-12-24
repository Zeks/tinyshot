import assert from 'node:assert';
import { captureAndOpen, hotkey, stageDrag, wait } from '../harness.mjs';

// Zoom out, draw an arrow, drag the screenshot right so the canvas grows,
// then switch to another flow item and back repeatedly: every return must
// show the exact same absolute positions, stage size, zoom and pan.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const stemA = await ed.evalJs("document.title.split(' — ').pop()");
  const ev = (type, x, y) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().firstElementChild.getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: rc.left + ${x}, clientY: rc.top + ${y}, bubbles: true, cancelable: true })); return 'x'; })()`);
  const state = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const w = document.getElementById('canvasWrap'); const pick = (k) => s.getLayers()[0].children.find(n => n.tinyshotKind === k); const b = pick('base'); const a = pick('arrow'); return { stem: document.title.split(' — ').pop(), scale: s.scaleX(), pos: [s.x(), s.y()], scroll: [w.scrollLeft, w.scrollTop], stageW: s.width() / s.scaleX(), stageH: s.height() / s.scaleY(), base: b ? [b.x(), b.y()] : null, arrow: a ? [a.x(), a.y()] : null }; })())`);

  const rc = JSON.parse(await ed.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.container().firstElementChild.getBoundingClientRect(); return { left: r.left, top: r.top }; })())"));
  for (let i = 0; i < 3; i++) {
    await ed.evalJs(`document.getElementById('canvasWrap').dispatchEvent(new WheelEvent('wheel', { clientX: ${rc.left + 200}, clientY: ${rc.top + 150}, deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true })); 'wheel'`);
    await wait(150);
  }
  await stageDrag(ed)('KeyA', 100, 80, 200, 140);
  await wait(400);
  let n = JSON.parse(await state());
  assert.ok(n.arrow, `arrow must be drawn, got ${JSON.stringify(n)}`);
  const gx = n.base[0] * n.scale + 100 * n.scale;
  const gy = n.base[1] * n.scale + 50 * n.scale;
  await ev('mousedown', gx, gy);
  for (let step = 1; step <= 5; step++) {
    await ev('mousemove', gx + step * 200, gy);
    await wait(150);
  }
  await ev('mouseup', gx + 1000, gy);
  await wait(900); // autosave debounce
  const before = JSON.parse(await state());
  assert.ok(before.stageW > 1500, `dragging the base right must grow the canvas past 1500, got ${before.stageW}`);

  // Second capture: a fresh editor whose flow contains both items.
  ed.ws.close();
  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  const stemB = await ed2.evalJs("document.title.split(' — ').pop()");
  assert.notEqual(stemA, stemB, 'need two distinct captures');
  const state2 = () => ed2.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const w = document.getElementById('canvasWrap'); const pick = (k) => s.getLayers()[0].children.find(n => n.tinyshotKind === k); const b = pick('base'); const a = pick('arrow'); return { stem: document.title.split(' — ').pop(), scale: s.scaleX(), pos: [s.x(), s.y()], scroll: [w.scrollLeft, w.scrollTop], stageW: s.width() / s.scaleX(), stageH: s.height() / s.scaleY(), base: b ? [b.x(), b.y()] : null, arrow: a ? [a.x(), a.y()] : null }; })())`);
  const openFlow = (stem) => ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stem)}))?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'opened'`);

  for (let round = 1; round <= 3; round++) {
    await openFlow(stemA);
    await wait(1200);
    const back = JSON.parse(await state2());
    assert.equal(back.stem, stemA, `round ${round}: single click must open A`);
    assert.deepEqual({ stageW: back.stageW, stageH: back.stageH }, { stageW: before.stageW, stageH: before.stageH }, `round ${round}: stage size must not grow on return, got ${back.stageW}x${back.stageH} vs ${before.stageW}x${before.stageH}`);
    assert.deepEqual(back.base, before.base, `round ${round}: base position must not drift, got ${JSON.stringify(back.base)} vs ${JSON.stringify(before.base)}`);
    assert.deepEqual(back.arrow, before.arrow, `round ${round}: arrow position must not drift, got ${JSON.stringify(back.arrow)} vs ${JSON.stringify(before.arrow)}`);
    assert.equal(back.scale, before.scale, `round ${round}: zoom must be remembered, got ${back.scale} vs ${before.scale}`);
    assert.deepEqual(back.pos, before.pos, `round ${round}: stage position must be remembered`);
    assert.deepEqual(back.scroll, before.scroll, `round ${round}: pan must be remembered, got ${JSON.stringify(back.scroll)} vs ${JSON.stringify(before.scroll)}`);
    await openFlow(stemB);
    await wait(1200);
    const onB = JSON.parse(await state2());
    assert.equal(onB.stem, stemB, `round ${round}: single click must open B`);
  }
  ed2.ws.close();
}
