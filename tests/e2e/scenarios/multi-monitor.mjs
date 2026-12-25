import assert from 'node:assert';
import { waitForPage, overlayPages, connect, wait, baseSize } from '../harness.mjs';

export default async function () {
  await waitForPage('overlay');
  const pages = await overlayPages();
  assert.ok(pages.length >= 2, `expected >=2 overlay windows, got ${pages.length}`);
  const conns = [];
  const infos = [];
  for (const p of pages) {
    const c = await connect(p);
    conns.push(c);
    infos.push(JSON.parse(await c.evalJs('JSON.stringify({ w: window.innerWidth, h: window.innerHeight, origin: window.__origin, display: window.__displaySize })')));
  }
  // Each window must exactly match its display's size/origin: Windows
  // clamps a constructor-sized window to the work area (48px taskbar
  // strip), which squashes the snapshot and crops the capture short
  // at the bottom. Inner size must equal the full display bounds.
  for (const info of infos) assert.deepEqual([info.w, info.h], [info.display?.width, info.display?.height], `overlay window must cover full display bounds: ${JSON.stringify(info)}`);
  const first = conns[0];
  const last = conns[conns.length - 1];
  await first.evalJs("document.body.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 100, bubbles: true })); 'down'");
  await wait(300);
  await last.evalJs("document.body.dispatchEvent(new MouseEvent('mousemove', { clientX: 200, clientY: 150, bubbles: true })); document.body.dispatchEvent(new MouseEvent('mouseup', { clientX: 200, clientY: 150, bubbles: true })); 'up'");
  await wait(300);
  await last.evalJs("document.getElementById('btn-ok').click(); 'ok'");
  for (const c of conns) c.ws.close();
  const ed = await connect(await waitForPage('editor'));
  await wait(1500);
  const expectedW = infos[infos.length - 1].origin.x + 200 - (infos[0].origin.x + 100);
  const expectedH = infos[infos.length - 1].origin.y + 150 - (infos[0].origin.y + 100);
  assert.deepEqual(await baseSize(ed), [expectedW, expectedH], 'cross-monitor capture stitched wrong size');
  ed.ws.close();
}
