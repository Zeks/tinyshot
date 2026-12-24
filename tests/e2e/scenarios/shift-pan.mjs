import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// Shift-drag must pan the canvas (grab-style: the stage follows the cursor),
// not drag the screenshot or draw. The base itself must not move.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // stage 1200x600, scrollable
  await wait(400);
  const state = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); const w = document.getElementById('canvasWrap'); return { scroll: [w.scrollLeft, w.scrollTop], base: [b.x(), b.y()] }; })())`);
  const ev = (type, x, y, shift = false) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().firstElementChild.getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: rc.left + ${x}, clientY: rc.top + ${y}, shiftKey: ${shift}, bubbles: true, cancelable: true })); return 'x'; })()`);

  const before = JSON.parse(await state());
  await ed.evalJs("document.getElementById('canvasWrap').scrollTo(200, 100); 'x'");
  await wait(150);

  // Shift-drag right/down by (120, 60): scroll must decrease by that amount.
  await ev('mousedown', 300, 200, true);
  await ev('mousemove', 420, 260, true);
  await wait(150);
  const mid = JSON.parse(await state());
  assert.deepEqual(mid.scroll, [80, 40], `shift-drag must pan the wrap, got scroll ${JSON.stringify(mid.scroll)}`);
  assert.deepEqual(mid.base, before.base, 'shift-drag must not move the base');
  await ev('mouseup', 420, 260, true);
  await wait(150);
  const after = JSON.parse(await state());
  assert.deepEqual(after.scroll, [80, 40], `scroll must stay after mouseup, got ${JSON.stringify(after.scroll)}`);
  assert.deepEqual(after.base, before.base, 'base must not move after shift-drag');

  // A plain drag (no Shift) on the base still drags the base, not the canvas.
  const s = JSON.parse(await state());
  await ev('mousedown', s.base[0] + 100, s.base[1] + 50);
  await ev('mousemove', s.base[0] + 160, s.base[1] + 90);
  await wait(150);
  await ev('mouseup', s.base[0] + 160, s.base[1] + 90);
  await wait(300);
  const plain = JSON.parse(await state());
  assert.ok(plain.base[0] > before.base[0] && plain.base[1] > before.base[1], `plain drag must move the base, got ${JSON.stringify(plain.base)} vs ${JSON.stringify(before.base)}`);
  ed.ws.close();
}
