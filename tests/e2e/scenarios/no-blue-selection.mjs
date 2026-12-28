import assert from 'node:assert';
import { waitForPage, overlayPages, connect, wait } from '../harness.mjs';

// A smooth drag right, then back left-up with the button never released,
// must not create a native text/image Range selection (blue highlight).
export default async function () {
  await waitForPage('overlay');
  let c = null;
  for (const p of await overlayPages()) {
    const cand = await connect(p);
    const origin = JSON.parse(await cand.evalJs('JSON.stringify(window.__origin)'));
    if (origin.x > -100) { c = cand; break; } // primary display (gotchas.md)
    cand.ws.close();
  }
  assert.ok(c, 'no primary overlay page');
  const inp = async (t, x, y, btn = 0) => {
    await c.send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', buttons: btn, clickCount: t === 'mousePressed' ? 1 : 0 });
  };
  const smooth = async (x1, y1, x2, y2) => {
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 10;
    for (let i = 1; i <= steps; i++) {
      await inp('mouseMoved', Math.round(x1 + (x2 - x1) * i / steps), Math.round(y1 + (y2 - y1) * i / steps), 1);
      await wait(16);
    }
  };
  const selType = () => c.evalJs("getSelection().type");
  try {
    await inp('mousePressed', 200, 200, 1); await wait(50);
    await smooth(200, 200, 1400, 900);
    assert.notEqual(await selType(), 'Range', 'blue selection during right drag');
    await smooth(1400, 900, 300, 250); // button still held: left-up return
    assert.notEqual(await selType(), 'Range', 'blue selection during left-up drag');
    const rect = JSON.parse(await c.evalJs("JSON.stringify(document.getElementById('selection').style.cssText)"));
    assert.ok(rect.includes('width'), 'selection rect must be painted');
    await inp('mouseReleased', 300, 250, 0);
    await wait(200);
    assert.notEqual(await selType(), 'Range', 'blue selection after release');
  } finally {
    c.ws.close();
  }
}
