import assert from 'node:assert';
import { captureAndOpen, stageDrag, wait } from '../harness.mjs';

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

  // Left/up, in gradual steps as a real mouse moves: boundDrag must pin the
  // node at the pad live (not drift right/down, not clip), stage must not
  // balloon, and fitCanvas must keep it there on release.
  const move = (mx, my) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('mousemove', { clientX: rc.left + ${mx}, clientY: rc.top + ${my}, bubbles: true })); return 'moved'; })()`);
  await drag(370, 270, 370, 270, false); // one grab, then pure moves
  for (const [mx, my] of [[340, 240], [310, 210], [280, 180], [250, 150], [220, 120], [190, 90], [160, 60], [130, 30], [100, 0], [70, -30], [40, -60], [10, -90]]) {
    await move(mx, my);
    await wait(120);
    s = JSON.parse(await state());
    assert.deepEqual({ x: s.x, y: s.y }, { x: Math.max(20, mx - 50), y: Math.max(20, my - 50) }, `node must follow the pointer, pinned at the pad once past it, while dragging left/up to (${mx},${my}), got (${s.x},${s.y})`);
    assert.ok(s.stageW <= 740 && s.stageH <= 440, `stage must not balloon while dragging left/up, got ${s.stageW}x${s.stageH}`);
  }
  await ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('mouseup', { clientX: rc.left + 10, clientY: rc.top - 90, bubbles: true })); return 'up'; })()`);
  await wait(300);
  s = JSON.parse(await state());
  assert.deepEqual({ x: s.x, y: s.y }, { x: 20, y: 20 }, `release must keep the node at the pad, got (${s.x},${s.y})`);
  assert.ok(s.stageW >= s.x + 400 + 20 && s.stageH >= s.y + 200 + 20, `stage must contain the node, got ${s.stageW}x${s.stageH} for node (${s.x},${s.y})`);

  // Multi-item: dragging the rect left/up must shift the base right/down AND
  // grow the stage to the base's far edge live — otherwise the base vanishes
  // off the right/bottom (stage stayed 440x240 while the base hit (380,430)).
  await stageDrag(ed)('KeyR', 100, 80, 200, 140);
  await wait(400);
  const all = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; return { stageW: s.width(), stageH: s.height(), nodes: s.getLayers()[0].children.filter(n => n.tinyshotKind).map(n => ({ kind: n.tinyshotKind, x: Math.round(n.x()), y: Math.round(n.y()) })) }; })())`);
  // Grab the rect's top stroke: a stroke-only rect misses hit-tests at its centre.
  await drag(150, 80, 150, 80, false);
  for (const [mx, my] of [[120, 60], [90, 40], [60, 20], [30, 0], [0, -20], [-30, -40], [-60, -60]]) {
    await move(mx, my);
    await wait(120);
    const a = JSON.parse(await all());
    const base = a.nodes.find((n) => n.kind === 'base');
    const rect = a.nodes.find((n) => n.kind === 'rect');
    assert.deepEqual({ x: rect.x, y: rect.y }, { x: Math.max(22, mx - 50), y: Math.max(22, my) }, `rect must follow the pointer, pinned at the pad once past it, at move (${mx},${my}), got (${rect.x},${rect.y})`);
    assert.ok(a.stageW >= base.x + 400 + 20 && a.stageH >= base.y + 200 + 20, `stage must contain the shifted base live, got ${a.stageW}x${a.stageH} for base (${base.x},${base.y}) at move (${mx},${my})`);
  }
  await ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('mouseup', { clientX: rc.left - 60, clientY: rc.top - 60, bubbles: true })); return 'up'; })()`);
  await wait(300);
  const a = JSON.parse(await all());
  assert.ok(a.stageW >= 440 && a.stageH >= 240, `release must keep a stage containing all items, got ${a.stageW}x${a.stageH}`);
  ed.ws.close();
}
