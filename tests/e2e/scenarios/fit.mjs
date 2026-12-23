import assert from 'node:assert';
import { captureAndOpen, key, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 1700, 1200);
  await key(ed)({ key: '0', code: 'Digit0', ctrlKey: true });
  await wait(300);
  const fit = JSON.parse(await ed.evalJs("JSON.stringify({ scale: window.tinyshotStage.scaleX(), label: document.getElementById('zoomLabel').textContent })"));
  assert.ok(fit.scale > 0 && fit.scale <= 1, `fit must scale <= 1, got ${fit.scale}`);
  assert.match(fit.label, /%$/, `zoom label must show %, got "${fit.label}"`);
  await key(ed)({ key: '1', code: 'Digit1', ctrlKey: true });
  await wait(300);
  const actual = JSON.parse(await ed.evalJs("JSON.stringify({ scale: window.tinyshotStage.scaleX(), label: document.getElementById('zoomLabel').textContent })"));
  assert.equal(actual.scale, 1, 'Ctrl+1 must reset to 100%');
  assert.equal(actual.label, '100%');
  ed.ws.close();
}
