import assert from 'node:assert';
import { captureAndOpen, stageDrag, wait } from '../harness.mjs';

// Flow images are scaled-down Ctrl+C crops (exportDataUrl(liveBounds())),
// refreshed live on canvas actions — before the 500ms autosave writes the
// disk _canvas.png that loadBase would otherwise serve.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200

  // Independent union of live nodes: shaft+head corners for arrows
  // (Konva getClientRect misses the head in X), plain rects otherwise.
  const unionExpr = `JSON.stringify((() => { const s = window.tinyshotStage; let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity; for (const n of s.getLayers()[0].children) { if (n.constructor.name === 'Transformer') continue; const sw = (n.strokeWidth && n.stroke() ? n.strokeWidth() || 0 : 0) / 2; const xs = [], ys = []; if (n.tinyshotKind === 'arrow') { const p = n.points(); const dx = p[2] - p[0], dy = p[3] - p[1]; const len = Math.hypot(dx, dy); const ux = dx / len, uy = dy / len; const bx = p[2] - ux * n.pointerLength(), by = p[3] - uy * n.pointerLength(); const px = -uy * n.pointerWidth() / 2, py = ux * n.pointerWidth() / 2; xs.push(p[0], p[2], bx + px, bx - px); ys.push(p[1], p[3], by + py, by - py); } else { const r = n.getClientRect({ relativeTo: s }); xs.push(r.x, r.x + r.width); ys.push(r.y, r.y + r.height); } minX = Math.min(minX, ...xs) - sw; maxX = Math.max(maxX, ...xs) + sw; minY = Math.min(minY, ...ys) - sw; maxY = Math.max(maxY, ...ys) + sw; } return { width: maxX - minX, height: maxY - minY }; })())`;
  const thumb = async () => JSON.parse(await ed.evalJs(`JSON.stringify((() => { const img = document.querySelector('#flow img.active'); const r = img.getBoundingClientRect(); return { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, height: Math.round(r.height), width: Math.round(r.width) }; })())`));
  const thumbSize = Number(await ed.evalJs("document.getElementById('flowSize').value"));
  const assertMatches = async (what) => {
    const u = JSON.parse(await ed.evalJs(unionExpr));
    const t = await thumb();
    const expected = u.width / u.height;
    const actual = t.naturalWidth / t.naturalHeight;
    assert.ok(Math.abs(actual - expected) < 0.03, `${what}: thumb ratio ${actual} must match live union ${expected} (${JSON.stringify(u)} vs ${JSON.stringify(t)})`);
    assert.equal(t.naturalHeight, thumbSize, `${what}: thumb must be scaled to the flow height`);
    assert.equal(t.height, thumbSize, `${what}: displayed tile must be ${thumbSize}px tall`);
    return t;
  };

  const before = await assertMatches('initial base-only thumb');

  // Draw a vertical arrow outside the base; check at 250ms, before autosave.
  await stageDrag(ed)('KeyA', 200, 200, 200, 400);
  await wait(250);
  const afterArrow = await assertMatches('after drawing arrow');
  assert.ok(Math.abs(afterArrow.naturalWidth - before.naturalWidth) > 5, `thumb must change on draw: ${JSON.stringify(before)} -> ${JSON.stringify(afterArrow)}`);

  // A second action (arrow far to the right) updates it again.
  await stageDrag(ed)('KeyA', 50, 300, 50, 500);
  await wait(250);
  const afterRect = await assertMatches('after drawing second arrow');
  assert.ok(Math.abs(afterRect.naturalWidth - afterArrow.naturalWidth) > 5, `thumb must change on second draw: ${JSON.stringify(afterArrow)} -> ${JSON.stringify(afterRect)}`);
  ed.ws.close();
}
