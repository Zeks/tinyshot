import assert from 'node:assert';
import { captureAndOpen, hotkey, wait } from '../harness.mjs';

// The flow is a horizontal strip: a vertical wheel over it must scroll it
// horizontally (deltaY -> scrollLeft), not do nothing.
export default async function () {
  await captureAndOpen(300, 300, 700, 500); // first capture
  hotkey();
  await wait(3000);
  const ed = await captureAndOpen(300, 300, 700, 500); // second capture, flow has both

  // Force overflow: max-size tiles (400px tall, ~2:1) exceed the window width.
  await ed.evalJs("const s = document.getElementById('flowSize'); s.value = '400'; s.dispatchEvent(new Event('input', { bubbles: true })); 'sized'");
  await wait(300);
  const overflow = JSON.parse(await ed.evalJs("JSON.stringify((() => { const f = document.getElementById('flow'); return { scrollWidth: f.scrollWidth, clientWidth: f.clientWidth, scrollLeft: f.scrollLeft }; })())"));
  assert.ok(overflow.scrollWidth > overflow.clientWidth, `flow must overflow to scroll: ${JSON.stringify(overflow)}`);
  assert.equal(overflow.scrollLeft, 0, `flow must start unscrolled: ${JSON.stringify(overflow)}`);

  const wheel = (deltaY) => ed.evalJs(`document.querySelector('#flow img').dispatchEvent(new WheelEvent('wheel', { deltaY: ${deltaY}, bubbles: true, cancelable: true })); 'wheel'`);
  const scrollLeft = () => ed.evalJs("document.getElementById('flow').scrollLeft");

  await wheel(120);
  assert.equal(await scrollLeft(), 120, 'wheel down over flow must scroll it right by deltaY');

  await wheel(-50);
  assert.equal(await scrollLeft(), 70, 'wheel up over flow must scroll it left by deltaY');

  ed.ws.close();
}
