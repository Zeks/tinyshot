import assert from 'node:assert';
import { captureAndOpen, stageDrag, key, wait } from '../harness.mjs';

// Q66: selecting an element shows a small opacity slider below the total
// selection, its right edge aligned with the selection's right edge;
// moving it sets every selected node's opacity (live, one undo step,
// autosaved), and deselecting hides it.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  const slider = () => ed.evalJs(`(() => { const el = document.getElementById('opacityControl'); const input = document.getElementById('opacityRange'); return { hidden: el.hidden, value: input.value, output: document.getElementById('opacityValue').textContent }; })()`);
  const opacities = () => ed.evalJs(`JSON.stringify(window.tinyshotStage.getLayers()[0].children.filter(n => n.tinyshotKind).map(n => [n.tinyshotKind, n.opacity()]))`);
  const setOpacity = async (pct) => ed.evalJs(`(() => { const i = document.getElementById('opacityRange'); i.value = '${pct}'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'set'; })()`);

  assert.deepEqual(await slider(), { hidden: true, value: '100', output: '100%' }, 'no selection: slider hidden');

  await stageDrag(ed)('KeyR', 50, 50, 150, 110); // rect, auto-selected
  await wait(400);
  let s = await slider();
  assert.deepEqual(s, { hidden: false, value: '100', output: '100%' }, 'selection shows the slider at 100%');

  // Below the union, right edge aligned with the union's right edge
  // (container px, stage at scale 1), and about 1/3 smaller than before
  // (width ~140, not ~210).
  const pos = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const st = window.tinyshotStage; const tr = st.getLayers()[0].children.find(n => n.constructor.name === 'Transformer'); const rects = tr.nodes().map(n => n.getClientRect({ relativeTo: st })); const right = Math.max(...rects.map(r => r.x + r.width)); const bottom = Math.max(...rects.map(r => r.y + r.height)); const el = document.getElementById('opacityControl'); const hr = document.getElementById('stageHolder').getBoundingClientRect(); const sr = el.getBoundingClientRect(); return { right, bottom, top: sr.top - hr.top, sliderRight: sr.right - hr.left, width: sr.width, height: sr.height }; })())`));
  assert.ok(pos.top > pos.bottom + 8 && pos.top <= pos.bottom + 20, `slider must sit just below the selection (top ${pos.top} vs bottom ${pos.bottom})`);
  assert.ok(Math.abs(pos.sliderRight - pos.right) <= 1, `slider right edge must align with the selection (${pos.sliderRight} vs ${pos.right})`);
  assert.ok(pos.width <= 160 && pos.width >= 100, `slider must be about 1/3 smaller than before, got width ${pos.width}`);
  assert.ok(pos.height <= 32, `slider must be about 1/3 smaller than before, got height ${pos.height}`);

  await setOpacity(40);
  await wait(200);
  assert.deepEqual(JSON.parse(await opacities()), [['base', 1], ['rect', 0.4]], 'slider sets only the selected node');
  assert.equal((await slider()).value, '40');

  // Ctrl+A: the slider shows the first selected node's opacity (base: 100)
  // and moving it sets every selected node to the same value.
  await key(ed)({ key: 'a', code: 'KeyA', ctrlKey: true });
  await wait(300);
  assert.equal((await slider()).value, '100', 'multi-selection shows the first node opacity');
  await setOpacity(50);
  await wait(200);
  assert.deepEqual(JSON.parse(await opacities()), [['base', 0.5], ['rect', 0.5]], 'slider sets all selected nodes');

  // One undo step restores the mixed state from before the slider drag.
  await key(ed)({ key: 'з', code: 'KeyZ', ctrlKey: true });
  await wait(800);
  assert.deepEqual(JSON.parse(await opacities()), [['base', 1], ['rect', 0.4]], 'undo restores pre-slider opacity');

  await ed.evalJs(`window.tinyshotStage.getLayers()[0].children.find(n => n.constructor.name === 'Transformer').nodes([]); 'cleared'`);
  await wait(300);
  assert.equal((await slider()).hidden, true, 'deselecting hides the slider');
  ed.ws.close();
}
