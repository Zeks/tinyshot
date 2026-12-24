import assert from 'node:assert';
import { captureAndOpen, hotkey, wait } from '../harness.mjs';

// Initial open: stage is 1.5x the screenshot clamped to [1500, 6000],
// centred in the viewport. Pan (wrap scroll) + zoom survive switching
// between flow items and come back exactly as left.
export default async function () {
  const ed1 = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const stemA = await ed1.evalJs("document.title.split(' — ').pop()");
  const view = () => ed1.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const w = document.getElementById('canvasWrap'); const rc = s.container().firstElementChild.getBoundingClientRect(); const wr = w.getBoundingClientRect(); const anchor = s.getLayers()[1].children[0]; return { stageW: s.width(), stageH: s.height(), scale: s.scaleX(), scroll: [w.scrollLeft, w.scrollTop], centerClient: [rc.left + s.x() + anchor.x() * s.scaleX(), rc.top + s.y() + anchor.y() * s.scaleY()], wrapCenter: [wr.left + w.clientWidth / 2, wr.top + w.clientHeight / 2] }; })())`);

  // 400x200 -> 1.5x is 600x300, floored at 1500 per dimension.
  let v = JSON.parse(await view());
  assert.deepEqual({ stageW: v.stageW, stageH: v.stageH }, { stageW: 1500, stageH: 1500 }, `initial stage must be 1.5x clamped to >=1500, got ${v.stageW}x${v.stageH}`);
  assert.equal(v.scale, 1, 'initial open must be at 100% zoom');
  assert.ok(Math.abs(v.centerClient[0] - v.wrapCenter[0]) <= 2 && Math.abs(v.centerClient[1] - v.wrapCenter[1]) <= 2, `stage centre must be centred in the viewport, got ${JSON.stringify(v.centerClient)} vs ${JSON.stringify(v.wrapCenter)}`);
  ed1.ws.close();

  hotkey();
  await wait(3000);
  const ed = await captureAndOpen(300, 300, 700, 500); // second capture, flow now has both
  const stemB = await ed.evalJs("document.title.split(' — ').pop()");
  assert.notEqual(stemA, stemB, 'need two distinct captures');

  const state = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const w = document.getElementById('canvasWrap'); return { stem: document.title.split(' — ').pop(), scale: s.scaleX(), pos: [s.x(), s.y()], scroll: [w.scrollLeft, w.scrollTop] }; })())`);
  const openFlow = (stem) => ed.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith(${JSON.stringify(stem)}))?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'opened'`);

  // Leave B zoomed + panned: Ctrl+wheel in, then scroll.
  const rc = JSON.parse(await ed.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.container().firstElementChild.getBoundingClientRect(); return { left: r.left, top: r.top }; })())"));
  await ed.evalJs(`document.getElementById('canvasWrap').dispatchEvent(new WheelEvent('wheel', { clientX: ${rc.left + 200}, clientY: ${rc.top + 150}, deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true })); 'wheel'`);
  await wait(150);
  await ed.evalJs("document.getElementById('canvasWrap').scrollTo(200, 100); 'panned'");
  await wait(150);
  const leftB = JSON.parse(await state());
  assert.ok(leftB.scale > 1, `B must be zoomed in before switching away, got ${leftB.scale}`);
  assert.deepEqual(leftB.scroll, [200, 100], `B scroll must be panned before switching away, got ${JSON.stringify(leftB.scroll)}`);

  // Switch to A: fresh open centres at 100%, not B's zoom/pan.
  await openFlow(stemA);
  await wait(1200);
  const onA = JSON.parse(await state());
  assert.equal(onA.stem, stemA, 'single click must open A');
  assert.equal(onA.scale, 1, `A's first open must be at 100%, got ${onA.scale}`);

  // Switch back to B: exactly the zoom/pan left behind.
  await openFlow(stemB);
  await wait(1200);
  const backB = JSON.parse(await state());
  assert.equal(backB.stem, stemB, 'single click must open B again');
  assert.equal(backB.scale, leftB.scale, `B zoom must be remembered, got ${backB.scale} vs ${leftB.scale}`);
  assert.deepEqual(backB.pos, leftB.pos, `B stage position must be remembered, got ${JSON.stringify(backB.pos)} vs ${JSON.stringify(leftB.pos)}`);
  assert.deepEqual(backB.scroll, leftB.scroll, `B pan must be remembered, got ${JSON.stringify(backB.scroll)} vs ${JSON.stringify(leftB.scroll)}`);
  ed.ws.close();
}
