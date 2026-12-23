import assert from 'node:assert';
import { waitForPage, connect, bodyDrag, wait } from '../harness.mjs';

export default async function () {
  const c = await connect(await waitForPage('overlay'));
  await bodyDrag(c)(300, 300, 700, 500);
  await wait(300);
  assert.equal(await c.evalJs("getComputedStyle(document.getElementById('actions')).animationName"), 'actionsPop');
  const { x, y } = JSON.parse(await c.evalJs("JSON.stringify((() => { const r = document.getElementById('btn-ok').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })())"));
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await wait(300);
  assert.match(await c.evalJs("getComputedStyle(document.getElementById('btn-ok')).transform"), /1\.12/, 'hover must scale button to 1.12');
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await wait(100);
  assert.match(await c.evalJs("getComputedStyle(document.getElementById('btn-ok')).transform"), /0\.88/, 'press must scale button to 0.88');
  c.ws.close();
}
