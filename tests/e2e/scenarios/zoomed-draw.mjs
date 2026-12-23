import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  // Zoom 200% with an offset, as Ctrl+wheel / Fit would leave it.
  await ed.evalJs("(() => { const s = window.tinyshotStage; s.scale({ x: 2, y: 2 }); s.position({ x: 100, y: 50 }); s.batchDraw(); return 'zoomed'; })()");
  // Container px (150,100)->(350,300) is stage (25,25)->(125,125).
  await stageDrag(ed)('KeyR', 150, 100, 350, 300);
  assert.deepEqual(await kinds(ed), ['base', 'rect']);
  const rect = JSON.parse(await ed.evalJs("JSON.stringify((() => { const r = window.tinyshotStage.getLayers()[0].children.find(n => n.tinyshotKind === 'rect'); return { x: r.x(), y: r.y(), width: r.width(), height: r.height() }; })())"));
  assert.deepEqual(rect, { x: 25, y: 25, width: 100, height: 100 }, 'rect must start at the cursor in stage coords when zoomed');
  ed.ws.close();
}
