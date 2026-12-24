import assert from 'node:assert';
import { captureAndOpen, key, kinds, stageDrag, wait } from '../harness.mjs';

// Ctrl+C crops to the live-element bounding box, but Konva's
// Arrow.getClientRect() only widens the rect in Y for the arrowhead, so a
// steep arrow's head (pointerWidth 12, stroke 4) sticks out in X beyond
// the crop and is cut off. The arrow must be the bounding extreme: draw it
// outside the base screenshot, then copy it alone (selected) and with
// everything (deselected). Exported size must cover the true shaft+head
// bounds (computed independently below), not Konva's rect. The drag is
// perfectly vertical: finishDraw used to drop it (rect width 0 < 3).
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200 at (550,650)
  await stageDrag(ed)('KeyA', 200, 200, 200, 400); // vertical arrow, head at bottom
  await wait(400);
  assert.deepEqual(await kinds(ed), ['base', 'arrow'], 'a perfectly vertical arrow must be drawn');

  // True bounds: shaft endpoints + head base corners, padded by stroke/2.
  const boundsExpr = `(a => { const p = a.points(); const dx = p[2] - p[0], dy = p[3] - p[1]; const len = Math.hypot(dx, dy); const ux = dx / len, uy = dy / len; const bx = p[2] - ux * a.pointerLength(), by = p[3] - uy * a.pointerLength(); const px = -uy * a.pointerWidth() / 2, py = ux * a.pointerWidth() / 2; const sw = (a.strokeWidth() || 0) / 2; const xs = [p[0], p[2], bx + px, bx - px]; const ys = [p[1], p[3], by + py, by - py]; return { minX: Math.min(...xs) - sw, maxX: Math.max(...xs) + sw, minY: Math.min(...ys) - sw, maxY: Math.max(...ys) + sw }; })`;
  const arrow = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const a = s.getLayers()[0].children.find(n => n.tinyshotKind === 'arrow'); return { ...${boundsExpr}(a), konva: a.getClientRect({ relativeTo: s }) }; })())`);
  const exported = async () => JSON.parse(await ed.evalJs(`(async () => { const clip = await window.tinyshot.readClipboard(); const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = clip.dataUrl; }); return JSON.stringify({ width: img.naturalWidth, height: img.naturalHeight }); })()`));
  const assertCovered = (ex, b, what) => {
    assert.ok(ex.width >= b.maxX - b.minX - 1 && ex.width < b.maxX - b.minX + 2, `${what}: width must cover the true bounds, got ${JSON.stringify(ex)} for ${b.maxX - b.minX}x${b.maxY - b.minY}`);
    assert.ok(ex.height >= b.maxY - b.minY - 1 && ex.height < b.maxY - b.minY + 2, `${what}: height must cover the true bounds, got ${JSON.stringify(ex)} for ${b.maxX - b.minX}x${b.maxY - b.minY}`);
  };

  // Selected copy: the arrow is still selected from the draw.
  let a = JSON.parse(await arrow());
  assert.ok(a.konva.width < a.maxX - a.minX - 2, `Konva rect (${a.konva.width}) must miss the head vs true width ${a.maxX - a.minX}`);
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  assertCovered(await exported(), a, 'selected copy');

  // Deselected copy: base + arrow union, arrow is the left/top extreme.
  await ed.evalJs(`window.tinyshotStage.getLayers()[0].children.find(n => n.constructor.name === 'Transformer').nodes([]); 'deselected'`);
  await key(ed)({ key: 'c', code: 'KeyC', ctrlKey: true });
  await wait(500);
  const union = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const a = s.getLayers()[0].children.find(n => n.tinyshotKind === 'arrow'); const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); const ab = ${boundsExpr}(a); const br = b.getClientRect({ relativeTo: s }); return { minX: ab.minX, minY: Math.min(ab.minY, br.y), maxX: Math.max(ab.maxX, br.x + br.width), maxY: Math.max(ab.maxY, br.y + br.height) }; })())`));
  assertCovered(await exported(), union, 'unselected copy');
  ed.ws.close();
}
