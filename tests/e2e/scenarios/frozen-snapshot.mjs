import assert from 'node:assert';
import { bodyDrag, connect, hotkey, kill, launch, overlayPages, targets, wait, waitForPage } from '../harness.mjs';

export default async function () {
  const overlay = await connect(await waitForPage('overlay'));
  // Frozen snapshot is shown (not the live desktop) before any drag.
  await wait(500);
  const snapshotSrc = await overlay.evalJs("document.getElementById('snapshot').src.slice(0, 22)");
  assert.equal(snapshotSrc, 'data:image/png;base64,', 'overlay must show a frozen snapshot image');
  assert.equal(await overlay.evalJs("document.getElementById('btn-cursor').getAttribute('aria-pressed')"), 'true', 'cursor toggle defaults to pressed');

  await bodyDrag(overlay)(300, 300, 700, 500);
  await overlay.evalJs("document.getElementById('btn-cursor').click(); 'toggle'");
  assert.equal(await overlay.evalJs("document.getElementById('btn-cursor').getAttribute('aria-pressed')"), 'false', 'toggle flips off');
  await overlay.evalJs("document.getElementById('btn-ok').click(); 'ok'");
  overlay.ws.close();
  await waitForPage('editor');

  // Preference is remembered across relaunch; Esc exits with no editor.
  kill();
  launch();
  await wait(10000);
  hotkey();
  await wait(3000);
  const overlay2 = await connect(await waitForPage('overlay'));
  await wait(500);
  assert.equal(await overlay2.evalJs("document.getElementById('btn-cursor').getAttribute('aria-pressed')"), 'false', 'cursor preference must persist');
  await overlay2.evalJs("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 'esc'");
  await wait(500);
  assert.equal((await overlayPages()).length, 0, 'Esc must close overlays');
  assert.ok(!(await targets()).some((t) => t.url.includes('editor')), 'Esc must not open an editor');
  overlay2.ws.close();
}
