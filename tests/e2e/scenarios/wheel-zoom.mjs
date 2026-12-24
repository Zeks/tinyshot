import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// Ctrl+wheel must keep the stage point under the cursor under the cursor,
// even though resizing the container recenters it in the wrap. Zooming out
// with the cursor over the grey margin (outside the stage) must not push
// the base past the canvas edge.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200, stage 1200x600
  await wait(400);
  const state = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); const rc = s.container().firstElementChild.getBoundingClientRect(); const w = document.getElementById('canvasWrap'); return { scale: s.scaleX(), pos: [s.x(), s.y()], cont: [s.width(), s.height()], rc: [rc.left, rc.top], base: [b.x(), b.y()], baseSize: [b.width(), b.height()], wrap: [w.clientWidth, w.clientHeight] }; })())`);
  const wheel = (cx, cy, dy) => ed.evalJs(`(() => { document.getElementById('canvasWrap').dispatchEvent(new WheelEvent('wheel', { clientX: ${cx}, clientY: ${cy}, deltaY: ${dy}, ctrlKey: true, bubbles: true, cancelable: true })); return 'x'; })()`);

  const check = async (cx, cy, dy, label, track = true) => {
    const before = JSON.parse(await state());
    const pt = { x: (cx - before.rc[0] - before.pos[0]) / before.scale, y: (cy - before.rc[1] - before.pos[1]) / before.scale };
    await wheel(cx, cy, dy);
    await wait(150);
    const after = JSON.parse(await state());
    const screen = [after.rc[0] + after.pos[0] + pt.x * after.scale, after.rc[1] + after.pos[1] + pt.y * after.scale];
    assert.deepEqual(after.pos, [0, 0], `${label}: stage.position must stay 0 on wheel zoom (non-zero clips the opposite edge)`);
    // Cursor-point invariant holds only while the stage is scrollable;
    // once it fits, scroll clamps and the point drifts, but nothing clips.
    if (track && after.cont[0] > after.wrap[0]) assert.ok(Math.abs(screen[0] - cx) <= 1, `${label}: stage point under cursor must stay under cursor (x), got ${screen[0]} vs ${cx}`);
    if (track && after.cont[1] > after.wrap[1]) assert.ok(Math.abs(screen[1] - cy) <= 1, `${label}: stage point under cursor must stay under cursor (y), got ${screen[1]} vs ${cy}`);
    const disp = [after.pos[0] + after.base[0] * after.scale, after.pos[1] + after.base[1] * after.scale];
    assert.ok(disp[0] >= -1 && disp[1] >= -1 && disp[0] + after.baseSize[0] * after.scale <= after.cont[0] + 1 && disp[1] + after.baseSize[1] * after.scale <= after.cont[1] + 1, `${label}: base must stay inside the canvas, got display ${JSON.stringify(disp)} size ${JSON.stringify(after.baseSize)} in container ${JSON.stringify(after.cont)} at scale ${after.scale}`);
  };

  // Zoom out with the cursor over the grey margin right of / below the stage.
  const s0 = JSON.parse(await state());
  const cx = Math.round(s0.rc[0] + s0.cont[0] + 60);
  const cy = Math.round(s0.rc[1] + s0.cont[1] + 40);
  for (let i = 0; i < 6; i++) await check(cx, cy, 120, `zoom-out ${i + 1} at margin`, false);
  // Zoom back in at the same point, and zoom out over the stage itself.
  for (let i = 0; i < 6; i++) await check(cx, cy, -120, `zoom-in ${i + 1} at margin`, false);
  // Mid-scroll, so scroll compensation has room in both directions.
  await ed.evalJs("document.getElementById('canvasWrap').scrollTo(100, 50); 'x'");
  await wait(150);
  const s1 = JSON.parse(await state());
  const ix = Math.round(s1.rc[0] + 200), iy = Math.round(s1.rc[1] + 150);
  for (let i = 0; i < 4; i++) await check(ix, iy, 120, `zoom-out ${i + 1} over stage`);
  ed.ws.close();
}
