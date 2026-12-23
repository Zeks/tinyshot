import assert from 'node:assert';
import { waitForPage, connect, bodyDrag, wait } from '../harness.mjs';

export default async function () {
  const c = await connect(await waitForPage('overlay'));
  await bodyDrag(c)(300, 300, 700, 500);
  await wait(200);
  assert.equal(await c.evalJs("document.getElementById('actions').hidden"), false, 'control block should show after drag');
  await c.evalJs("document.getElementById('btn-redrag').click(); 'redrag'");
  await wait(200);
  assert.equal(await c.evalJs("document.getElementById('actions').hidden"), true, 'control block should hide on redrag');
  await c.evalJs("document.body.dispatchEvent(new MouseEvent('mousemove', { clientX: 900, clientY: 600, bubbles: true })); 'move'");
  await wait(200);
  assert.equal(await c.evalJs("document.getElementById('actions').hidden"), true, 'control block must stay hidden while re-dragging');
  await c.evalJs("document.body.dispatchEvent(new MouseEvent('mouseup', { clientX: 900, clientY: 600, bubbles: true })); 'up'");
  await wait(200);
  assert.equal(await c.evalJs("document.getElementById('actions').hidden"), false, 'control block should reappear on release');
  assert.equal(await c.evalJs("document.getElementById('selection').style.cssText"), 'left: 300px; top: 300px; width: 600px; height: 300px;', 'top-left must stay fixed during re-drag');
  c.ws.close();
}
