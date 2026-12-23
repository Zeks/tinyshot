import assert from 'node:assert';
import { captureAndOpen, key, kinds, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  // Russian layout: с = KeyC, м = KeyV, к = KeyR
  await key(ed)({ key: 'с', code: 'KeyC', ctrlKey: true });
  await wait(800);
  await key(ed)({ key: 'м', code: 'KeyV', ctrlKey: true });
  await wait(1200);
  assert.ok((await kinds(ed)).includes('paste'), 'Ctrl+V must paste from system clipboard');
  await key(ed)({ key: 'к', code: 'KeyR' });
  await wait(200);
  assert.equal(await ed.evalJs("document.querySelector('[data-tool=\"rect\"]').classList.contains('active')"), true, 'Russian к must activate rect tool');
  ed.ws.close();
}
