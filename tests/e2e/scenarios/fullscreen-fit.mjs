import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// A fresh capture opens the editor fullscreen (Q79) with the screenshot
// fitted as large as possible, fully visible in the viewport.
export default async function () {
  const ed = await captureAndOpen(50, 50, 1910, 1070); // base 1860x1020: taller than the wrap
  await wait(500);
  // Browser.getWindowForTarget needs the browser-level WS, not the page WS;
  // fullscreen shows up as the viewport spanning the whole display.
  const dims = JSON.parse(await ed.evalJs('JSON.stringify({ inner: [window.innerWidth, window.innerHeight], screen: [screen.width, screen.height] })'));
  assert.deepEqual(dims.inner, dims.screen, `editor must be fullscreen after a capture, got inner ${dims.inner} vs screen ${dims.screen}`);
  const v = JSON.parse(await ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const w = document.getElementById('canvasWrap'); const rc = s.container().firstElementChild.getBoundingClientRect(); const wr = w.getBoundingClientRect(); const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); const sc = s.scaleX(); return { scale: sc, base: [rc.left + s.x() + b.x() * sc, rc.top + s.y() + b.y() * sc, rc.left + s.x() + (b.x() + b.width()) * sc, rc.top + s.y() + (b.y() + b.height()) * sc], wrap: [wr.left, wr.top, wr.right, wr.bottom] }; })())`));
  assert.ok(v.scale < 1, `an 1860x1020 shot must be scaled down to fit, got ${v.scale}`);
  assert.ok(v.base[0] >= v.wrap[0] - 1 && v.base[1] >= v.wrap[1] - 1 && v.base[2] <= v.wrap[2] + 1 && v.base[3] <= v.wrap[3] + 1, `screenshot must be fully inside the viewport, got ${JSON.stringify(v)}`);
  ed.ws.close();
}
