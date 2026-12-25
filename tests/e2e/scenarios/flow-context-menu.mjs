import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// The flow right-click menu is a native OS menu (main: Menu.popup at the
// raw click): Windows draws it above the window, so a click at the
// bottom-right corner is passed through untouched — no DOM menu, no
// flip, no clamp.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  const corner = JSON.parse(await ed.evalJs("JSON.stringify({ x: window.innerWidth - 10, y: window.innerHeight - 10 })"));
  await ed.evalJs(`document.querySelector('#flow img').dispatchEvent(new MouseEvent('contextmenu', { clientX: ${corner.x}, clientY: ${corner.y}, bubbles: true, cancelable: true })); 'menu'`);
  await wait(300);
  const menu = JSON.parse(await ed.evalJs("(async () => JSON.stringify(await window.tinyshot.lastContextMenu()))()"));
  assert.equal(menu?.kind, 'flow', `native menu must be the flow menu: ${JSON.stringify(menu)}`);
  assert.equal(menu.x, corner.x, `native menu must pop at the raw click x: ${JSON.stringify(menu)}`);
  assert.equal(menu.y, corner.y, `native menu must pop at the raw click y: ${JSON.stringify(menu)}`);
  assert.ok(menu.labels.some((l) => l.startsWith('Open')) && menu.labels.some((l) => l.startsWith('Copy')) && menu.labels.some((l) => l.startsWith('Delete')), `native menu missing items: ${menu.labels}`);
  assert.equal(await ed.evalJs("document.querySelectorAll('.flowMenu').length"), 0, 'no DOM menu may be rendered');
  // Dismiss the native menu with a click away from it; editor must live.
  await ed.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 10, button: 'left', clickCount: 1 });
  await ed.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', clickCount: 1 });
  await wait(200);
  assert.equal(await ed.evalJs("document.title.includes('TinyShot Editor')"), true, 'editor must survive dismissing the native menu');
  ed.ws.close();
}
