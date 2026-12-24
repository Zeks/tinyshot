import assert from 'node:assert';
import { captureAndOpen, key, stageDrag, wait } from '../harness.mjs';

// The canvas is rooted to an invisible center anchor: the screenshot opens
// centered in a stage 1.5x its size (clamped to >=1500), and dragging ANY element (the
// screenshot included) grows the stage symmetrically around the anchor, so
// the anchor stays at the stage center and nothing is pinned or clipped.
// Ctrl+C crops to the live-element bounding box (anchor excluded).
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const all = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const anchor = s.getLayers()[1].children[0]; return { stageW: s.width(), stageH: s.height(), anchor: { x: anchor.x(), y: anchor.y() }, nodes: s.getLayers()[0].children.filter(n => n.tinyshotKind).map(n => ({ kind: n.tinyshotKind, x: Math.round(n.x()), y: Math.round(n.y()) })) }; })())`);
  const ev = (type, x, y) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: rc.left + ${x}, clientY: rc.top + ${y}, bubbles: true })); return 'x'; })()`);
  const assertAnchored = (a, what) => {
    assert.equal(a.anchor.x, a.stageW / 2, `anchor must stay at the stage center horizontally (${what}), got ${a.anchor.x} in ${a.stageW}`);
    assert.equal(a.anchor.y, a.stageH / 2, `anchor must stay at the stage center vertically (${what}), got ${a.anchor.y} in ${a.stageH}`);
  };

  // Initial: screenshot centered in a 1.5x (floored at 1500) stage, anchor at the center.
  let a = JSON.parse(await all());
  assert.deepEqual(a.nodes, [{ kind: 'base', x: 550, y: 650 }], 'screenshot must open centered');
  assert.deepEqual({ stageW: a.stageW, stageH: a.stageH }, { stageW: 1500, stageH: 1500 }, 'stage must be 1.5x the screenshot, floored at 1500');
  assertAnchored(a, 'initial');

  // Drag the BASE itself right/down past the stage edge: it must follow the
  // pointer (no pinning), the stage must grow live, and the anchor must stay
  // centered. Grab at base offset (100, 50).
  await ev('mousedown', 650, 700); // base (550,650) + offset (100, 50)
  for (const [mx, my] of [[850, 900], [1250, 1300], [1550, 1600]]) {
    await ev('mousemove', mx, my);
    await wait(150);
    a = JSON.parse(await all());
    const base = a.nodes.find((n) => n.kind === 'base');
    assert.ok(base.x >= 20 && base.y >= 20, `base must stay inside the stage, got (${base.x},${base.y}) at move (${mx},${my})`);
    assert.ok(a.stageW >= base.x + 400 + 20 && a.stageH >= base.y + 200 + 20, `stage must contain the base live, got ${a.stageW}x${a.stageH} for base (${base.x},${base.y}) at move (${mx},${my})`);
    assertAnchored(a, `base drag to (${mx},${my})`);
  }
  await ev('mouseup', 1550, 1600);
  await wait(300);
  a = JSON.parse(await all());
  assert.ok(a.stageW > 1500 && a.stageH > 1500, `stage must keep the growth after release, got ${a.stageW}x${a.stageH}`);
  assertAnchored(a, 'after base right/down release');

  // Drag the base back left/up past the stage origin, gradually: the base
  // follows the pointer, the stage grows symmetrically (it balloons, by
  // design), and the anchor stays centered at every step.
  const baseNow = a.nodes.find((n) => n.kind === 'base');
  const gx = baseNow.x + 100;
  const gy = baseNow.y + 50;
  await ev('mousedown', gx, gy);
  for (const [mx, my] of [[gx - 100, gy - 100], [gx - 300, gy - 300], [gx - 600, gy - 600], [-60, -60]]) {
    await ev('mousemove', mx, my);
    await wait(150);
    a = JSON.parse(await all());
    const base = a.nodes.find((n) => n.kind === 'base');
    assert.ok(base.x >= 20 && base.y >= 20, `base must stay inside the stage, got (${base.x},${base.y}) at move (${mx},${my})`);
    assert.ok(a.stageW >= base.x + 400 + 20 && a.stageH >= base.y + 200 + 20, `stage must contain the base live, got ${a.stageW}x${a.stageH} for base (${base.x},${base.y}) at move (${mx},${my})`);
    assertAnchored(a, `base drag to (${mx},${my})`);
  }
  await ev('mouseup', -60, -60);
  await wait(300);
  a = JSON.parse(await all());
  assertAnchored(a, 'after base left/up release');
  const baseAfter = a.nodes.find((n) => n.kind === 'base');
  assert.ok(baseAfter.x >= 20 && baseAfter.y >= 20, `base must stay inside the stage after release, got (${baseAfter.x},${baseAfter.y})`);

  // Multi-item: a rect drawn on top, then the BASE dragged left/up — the rect
  // must shift right/down with the growth and stay inside the stage live.
  await stageDrag(ed)('KeyR', 100, 80, 200, 140);
  await wait(400);
  a = JSON.parse(await all());
  assert.ok(a.nodes.some((n) => n.kind === 'rect'), 'rect must be drawn');
  const rectStart = a.nodes.find((n) => n.kind === 'rect');
  const baseStart = a.nodes.find((n) => n.kind === 'base');
  await ev('mousedown', baseStart.x + 100, baseStart.y + 50);
  for (const [mx, my] of [[baseStart.x - 50, baseStart.y - 50], [baseStart.x - 200, baseStart.y - 200], [-60, -60]]) {
    await ev('mousemove', mx, my);
    await wait(150);
    a = JSON.parse(await all());
    const base = a.nodes.find((n) => n.kind === 'base');
    const rect = a.nodes.find((n) => n.kind === 'rect');
    assert.ok(rect.x >= rectStart.x && rect.y >= rectStart.y, `rect must shift right/down as the base moves left/up, got (${rect.x},${rect.y}) from (${rectStart.x},${rectStart.y})`);
    assert.ok(a.stageW >= rect.x + 100 + 20 && a.stageH >= rect.y + 60 + 20, `stage must contain the shifted rect live, got ${a.stageW}x${a.stageH} for rect (${rect.x},${rect.y})`);
    assertAnchored(a, `multi-item drag to (${mx},${my})`);
  }
  await ev('mouseup', -60, -60);
  await wait(300);

  // Ctrl+C (no selection) crops to the live-element bounding box: the
  // exported pixels must be the union of base + rect, not the whole stage.
  await ed.evalJs(`window.tinyshotStage.getLayers()[0].children.find(n => n.constructor.name === 'Transformer').nodes([]); 'deselected'`);
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  const crop = JSON.parse(await ed.evalJs(`(async () => { const s = window.tinyshotStage; const rects = s.getLayers()[0].children.filter(n => n.tinyshotKind).map(n => n.getClientRect({ relativeTo: s })).filter(r => r.width > 0 && r.height > 0); const union = { x: Math.min(...rects.map(r => r.x)), y: Math.min(...rects.map(r => r.y)), width: Math.max(...rects.map(r => r.x + r.width)) - Math.min(...rects.map(r => r.x)), height: Math.max(...rects.map(r => r.y + r.height)) - Math.min(...rects.map(r => r.y)) }; const clip = await window.tinyshot.readClipboard(); const img = clip.dataUrl ? await Promise.race([new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = clip.dataUrl; }), new Promise((_, rej) => setTimeout(() => rej(new Error('clipboard image never loaded')), 5000))]) : null; return JSON.stringify({ exported: img ? { width: img.naturalWidth, height: img.naturalHeight } : { width: 0, height: 0 }, union, stageW: s.width(), stageH: s.height() }); })()`));
  assert.ok(Math.abs(crop.exported.width - crop.union.width) <= 1 && Math.abs(crop.exported.height - crop.union.height) <= 1, `Ctrl+C must export the live-element bounding box, got ${JSON.stringify(crop.exported)} for union ${JSON.stringify(crop.union)}`);
  assert.ok(crop.exported.width < crop.stageW && crop.exported.height < crop.stageH, 'Ctrl+C export must be cropped, not the whole stage');
  ed.ws.close();
}
