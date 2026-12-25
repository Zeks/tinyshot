import assert from 'node:assert';
import { captureAndOpen, key, wait } from '../harness.mjs';

// Q68/Q69/Q70: Fit uses the min ratio (whole stage fits), the editor flow
// slider persists on change, and settings:save reports hotkeyOk.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // 1500x1500 stage at 100%
  const fitCheck = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const w = document.getElementById('canvasWrap'); const availW = Math.max(50, w.clientWidth - 32); const availH = Math.max(50, w.clientHeight - 32); const expected = Math.min(1, Math.max(0.25, Math.min(availW / 1500, availH / 1500))); return { scale: s.scaleX(), expected, stageW: s.width(), stageH: s.height(), clientW: w.clientWidth, clientH: w.clientHeight }; })())`);

  await key(ed)({ key: '0', code: 'Digit0', ctrlKey: true });
  await wait(300);
  const fit = JSON.parse(await fitCheck());
  assert.ok(Math.abs(fit.scale - fit.expected) < 1e-9, `Fit must use the min ratio: scale ${fit.scale}, expected ${fit.expected}`);
  assert.ok(fit.stageW <= fit.clientW - 32 + 1 && fit.stageH <= fit.clientH - 32 + 1, `fitted stage must fit the visible wrap, got ${fit.stageW}x${fit.stageH} in ${fit.clientW}x${fit.clientH}`);

  // Flow slider: input only previews; change persists.
  await ed.evalJs(`(() => { const i = document.getElementById('flowSize'); i.value = '200'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'set'; })()`);
  await wait(500);
  assert.equal(JSON.parse(await ed.evalJs(`(async () => JSON.stringify(await window.tinyshot.getSettings()))()`)).flowThumbSize, 200, 'flow slider change must persist flowThumbSize');
  await ed.evalJs(`(() => { const i = document.getElementById('flowSize'); i.value = '120'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 'restored'; })()`);
  await wait(500);

  // settings:save reports whether the hotkey registered.
  // 'ctrl+alt+delete' is valid but OS-reserved: register() returns false.
  const okCheck = () => ed.evalJs(`(async () => { const s = await window.tinyshot.getSettings(); const bad = await window.tinyshot.saveSettings({ ...s, hotkey: 'ctrl+alt+delete' }); const good = await window.tinyshot.saveSettings({ ...s, hotkey: 'ctrl+printscreen' }); return { badOk: bad.hotkeyOk, goodOk: good.hotkeyOk, restored: good.settings.hotkey }; })()`);
  const ok = await okCheck();
  assert.deepEqual(ok, { badOk: false, goodOk: true, restored: 'ctrl+printscreen' }, `hotkeyOk must reflect registration, got ${JSON.stringify(ok)}`);
  ed.ws.close();
}
