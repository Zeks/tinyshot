import assert from 'node:assert';
import { waitForPage, overlayPages, connect, wait } from '../harness.mjs';

// Hovering a window snaps the preview to its bounds; a click (no drag)
// commits it and shows the actions. Real CDP input, primary display only.
export default async function () {
  await waitForPage('overlay');
  let c = null;
  for (const p of await overlayPages()) {
    const cand = await connect(p);
    const origin = JSON.parse(await cand.evalJs('JSON.stringify(window.__origin)'));
    if (origin.x > -100) { c = cand; break; }
    cand.ws.close();
  }
  assert.ok(c, 'no primary overlay page');
  const inp = async (t, x, y, btn = 0) => {
    await c.send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', buttons: btn, clickCount: t === 'mousePressed' ? 1 : 0 });
    await wait(120);
  };
  const sel = () => c.evalJs("document.getElementById('selection').style.cssText");
  const hidden = () => c.evalJs("document.getElementById('selection').hidden");
  const actionsHidden = () => c.evalJs("document.getElementById('actions').hidden");
  try {
    await c.evalJs("window.__setTopWindows([{ x: 300, y: 300, width: 400, height: 200, title: 'Test' }]); 'set'");
    await inp('mouseMoved', 100, 100);
    assert.equal(await hidden(), true, 'no preview outside any window');
    await inp('mouseMoved', 500, 400);
    assert.equal(await hidden(), false, 'preview must show over a window');
    assert.equal(await sel(), 'left: 300px; top: 300px; width: 400px; height: 200px;', 'preview must snap to window bounds');
    assert.equal(await actionsHidden(), true, 'actions stay hidden during hover preview');
    await inp('mousePressed', 500, 400, 1);
    await inp('mouseReleased', 500, 400, 0);
    assert.equal(await actionsHidden(), false, 'click on a hovered window must commit it and show actions');
    assert.equal(await sel(), 'left: 300px; top: 300px; width: 400px; height: 200px;', 'committed selection must be the window bounds');
  } finally {
    c.ws.close();
  }
}
