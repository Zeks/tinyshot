import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// Physical limit: the canvas is at most MAX_CANVAS_SIZE (6000) px square and
// nothing can be dragged so its borders cross that area. The editable area
// shows a white/light-grey transparency checkerboard.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const all = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); return { stageW: s.width(), stageH: s.height(), base: { x: Math.round(b.x()), y: Math.round(b.y()) } }; })())`);
  const ev = (type, x, y) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: rc.left + ${x}, clientY: rc.top + ${y}, bubbles: true })); return 'x'; })()`);

  // Checkerboard on the editable area.
  const board = await ed.evalJs(`(() => { const cs = getComputedStyle(document.querySelector('.konvajs-content')); return { image: cs.backgroundImage, size: cs.backgroundSize }; })()`);
  assert.ok(board.image.includes('conic-gradient'), `editable area must show a checkerboard, got ${board.image}`);
  assert.equal(board.size, '20px 20px');

  const assertInside = (a, what) => {
    assert.ok(a.stageW <= 6000 && a.stageH <= 6000, `stage must stay within 6000 square (${what}), got ${a.stageW}x${a.stageH}`);
    assert.ok(a.base.x >= 0 && a.base.y >= 0, `base borders must not cross the origin (${what}), got (${a.base.x},${a.base.y})`);
    assert.ok(a.base.x + 400 <= 6000 && a.base.y + 200 <= 6000, `base borders must not cross 6000 (${what}), got (${a.base.x},${a.base.y})`);
  };

  // Drag the base far right/down: stage caps at 6000, base stops at the edge.
  await ev('mousedown', 500, 250);
  for (const [mx, my] of [[2000, 1500], [4000, 3500], [9000, 9000]]) {
    await ev('mousemove', mx, my);
    await wait(150);
    assertInside(JSON.parse(await all()), `right/down move to (${mx},${my})`);
  }
  await ev('mouseup', 9000, 9000);
  await wait(300);
  assertInside(JSON.parse(await all()), 'after right/down release');

  // Drag it back far left/up: borders never cross the origin.
  let a = JSON.parse(await all());
  await ev('mousedown', a.base.x + 100, a.base.y + 50);
  for (const [mx, my] of [[-2000, -1500], [-9000, -9000]]) {
    await ev('mousemove', mx, my);
    await wait(150);
    assertInside(JSON.parse(await all()), `left/up move to (${mx},${my})`);
  }
  await ev('mouseup', -9000, -9000);
  await wait(300);
  assertInside(JSON.parse(await all()), 'after left/up release');
  ed.ws.close();
}
