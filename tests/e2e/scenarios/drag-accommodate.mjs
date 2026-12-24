import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// Dragging a node by its body must expand the canvas (Q17), not clip the node
// at the stage edge: stage grows live during the drag, and on release the
// stage is the union offset + size + pad, in every direction.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200 at (20,20), stage 440x240
  const state = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); return { x: b.x(), y: b.y(), stageW: s.width(), stageH: s.height() }; })())`);
  assert.deepEqual(JSON.parse(await state()), { x: 20, y: 20, stageW: 440, stageH: 240 });

  const drag = (x1, y1, x2, y2, release) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().getBoundingClientRect(); const ev = (type, x, y) => s.container().firstElementChild.dispatchEvent(new MouseEvent(type, { clientX: rc.left + x, clientY: rc.top + y, bubbles: true })); ev('mousedown', ${x1}, ${y1}); ev('mousemove', ${x2}, ${y2}); ${release ? `ev('mouseup', ${x2}, ${y2});` : ''} return 'dragged'; })()`);
  await wait(300);

  // Right/down: +300,+200 from the grab point. Live (before mouseup) the
  // stage must already cover the node's far edge (720,420) + pad.
  await drag(70, 70, 370, 270, false);
  await wait(200);
  let s = JSON.parse(await state());
  assert.deepEqual({ x: s.x, y: s.y }, { x: 320, y: 220 }, 'node must follow the pointer');
  assert.ok(s.stageW >= 740 && s.stageH >= 440, `stage must grow live, got ${s.stageW}x${s.stageH}`);
  await drag(370, 270, 370, 270, true);
  await wait(300);
  assert.deepEqual(JSON.parse(await state()), { x: 320, y: 220, stageW: 740, stageH: 440 }, 'release must keep the grown stage');

  // Left/up: drag the node past the top-left corner. boundDrag must keep it
  // at the pad live, and fitCanvas must keep it there on release.
  await drag(370, 270, 30, 30, false);
  await wait(200);
  s = JSON.parse(await state());
  assert.ok(s.x >= 20 && s.y >= 20, `node must stay inside live, got (${s.x},${s.y})`);
  await drag(30, 30, 30, 30, true);
  await wait(300);
  s = JSON.parse(await state());
  assert.ok(s.x >= 20 && s.y >= 20, `node must stay inside on release, got (${s.x},${s.y})`);
  assert.ok(s.stageW >= s.x + 400 + 20 && s.stageH >= s.y + 200 + 20, `stage must contain the node, got ${s.stageW}x${s.stageH} for node (${s.x},${s.y})`);
  ed.ws.close();
}
