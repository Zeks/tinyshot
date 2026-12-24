import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await wait(600); // let the editor window settle before measuring rects
  // Zoom 200% with an offset, as Ctrl+wheel / Fit would leave it.
  await ed.evalJs("(() => { const s = window.tinyshotStage; const cw = s.width() / s.scaleX(), ch = s.height() / s.scaleY(); s.scale({ x: 2, y: 2 }); s.width(Math.round(cw * 2)); s.height(Math.round(ch * 2)); s.position({ x: 100, y: 50 }); s.batchDraw(); return 'zoomed'; })()");
  await wait(300);
  // Container px (150,100)->(350,300) is stage (25,25)->(125,125).
  await stageDrag(ed)('KeyR', 150, 100, 350, 300);
  assert.deepEqual(await kinds(ed), ['base', 'rect']);
  const rect = JSON.parse(await ed.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.getLayers()[0].children.find(n => n.tinyshotKind === 'rect'); return { x: r.x(), y: r.y(), width: r.width(), height: r.height() }; })())"));
  // Sub-pixel container-rect offsets can shift the start by <1px.
  assert.ok(Math.abs(rect.x - 25) <= 1 && Math.abs(rect.y - 25) <= 1 && Math.abs(rect.width - 100) <= 1 && Math.abs(rect.height - 100) <= 1, `rect must start at the cursor in stage coords when zoomed, got ${JSON.stringify(rect)}`);
  ed.ws.close();
}
