import assert from 'node:assert';
import { captureAndOpen, connect, hotkey, stageDrag, wait, waitForPage } from '../harness.mjs';

export default async function () {
  // Two captures: A (older) and B (freshest).
  const edA = await captureAndOpen(300, 300, 700, 500);
  const stemA = await edA.evalJs("document.title.split(' — ').pop()");
  edA.ws.close();
  hotkey();
  await wait(3000);
  const edB = await captureAndOpen(300, 300, 700, 500);
  const stemB = await edB.evalJs("document.title.split(' — ').pop()");
  assert.notEqual(stemA, stemB, 'need two distinct captures');

  // Open the older one from the browser.
  await edB.evalJs("window.tinyshot.openBrowserWindow(); 'opened'");
  await wait(1500);
  const br = await connect(await waitForPage('browser'));
  await wait(1500);
  // The root's first batch is legacy flat files ('S' > '2' in the basename
  // sort); go to today's date folder and shrink thumbs so both captures fit.
  await br.evalJs(`[...document.querySelectorAll('#tree .treeRow')].find(r => { const p = r.dataset.path.split(/[\\\\/]/); return p[p.length - 2] === 'screenshots' && p[p.length - 1] === ${JSON.stringify(stemA.slice(0, 8))} && p[p.length - 3] !== 'scrap'; })?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'dir'`);
  await wait(1200);
  await br.evalJs("const s = document.getElementById('thumbSize'); s.value = '40'; s.dispatchEvent(new Event('input')); '40'");
  await wait(800);
  const found = await br.evalJs(`[...document.querySelectorAll('#grid .cell')].find(c => c.dataset.file.endsWith(${JSON.stringify(stemA)}))?.dataset.file ?? ''`);
  assert.ok(found, `older capture ${stemA} must be in the browser grid`);
  await br.evalJs(`[...document.querySelectorAll('#grid .cell')].find(c => c.dataset.file.endsWith(${JSON.stringify(stemA)}))?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'dbl'`);
  await wait(1500);
  const ed = await connect(await waitForPage('editor'));
  await wait(1500);
  assert.equal(await ed.evalJs("document.title.split(' — ').pop()"), stemA, 'double-click must open the older capture');

  // Merely opening it must NOT install it at the front of the flow.
  const frontBefore = await ed.evalJs("document.querySelector('#flow img')?.title ?? ''");
  assert.ok(frontBefore.endsWith(stemB), `unedited browser-open must stay behind the freshest, got ${frontBefore}`);

  // Editing (autosave writes the _canvas files) installs it at the front.
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(1500);
  const frontAfter = await ed.evalJs("document.querySelector('#flow img')?.title ?? ''");
  assert.ok(frontAfter.endsWith(stemA), `edited capture must become freshest in the flow, got ${frontAfter}`);
  ed.ws.close();
  edB.ws.close();
  br.ws.close();
}
