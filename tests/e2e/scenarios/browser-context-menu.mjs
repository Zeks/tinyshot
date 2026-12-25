import assert from 'node:assert';
import { captureAndOpen, connect, wait, waitForPage } from '../harness.mjs';

// Same native-menu rule for the browser: right-click pops a Windows
// menu at the raw click, not a DOM menu that can be cut off.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await ed.evalJs("window.tinyshot.openBrowserWindow(); 'opened'");
  await wait(1500);
  const br = await connect(await waitForPage('browser'));
  await wait(1500);
  assert.ok((await br.evalJs("document.querySelectorAll('#grid .cell').length")) >= 1, 'browser grid must show screenshots');
  const corner = JSON.parse(await br.evalJs("JSON.stringify({ x: window.innerWidth - 10, y: window.innerHeight - 10 })"));
  await br.evalJs(`document.querySelector('#grid .cell').dispatchEvent(new MouseEvent('contextmenu', { clientX: ${corner.x}, clientY: ${corner.y}, bubbles: true, cancelable: true })); 'menu'`);
  await wait(300);
  const menu = JSON.parse(await br.evalJs("(async () => JSON.stringify(await window.tinyshot.lastContextMenu()))()"));
  assert.equal(menu?.kind, 'browser', `native menu must be the browser menu: ${JSON.stringify(menu)}`);
  assert.equal(menu.x, corner.x, `native menu must pop at the raw click x: ${JSON.stringify(menu)}`);
  assert.equal(menu.y, corner.y, `native menu must pop at the raw click y: ${JSON.stringify(menu)}`);
  assert.ok(menu.labels.some((l) => l.startsWith('Open')) && menu.labels.some((l) => l.startsWith('Copy')) && menu.labels.some((l) => l.startsWith('Scrap') || l.startsWith('Delete permanently')), `native menu missing items: ${menu.labels}`);
  assert.equal(await br.evalJs("document.querySelectorAll('.ctxMenu').length"), 0, 'no DOM menu may be rendered');
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 10, button: 'left', clickCount: 1 });
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', clickCount: 1 });
  await wait(200);
  assert.equal(await br.evalJs("document.getElementById('grid') !== null"), true, 'browser must survive dismissing the native menu');
  br.ws.close();
  ed.ws.close();
}
