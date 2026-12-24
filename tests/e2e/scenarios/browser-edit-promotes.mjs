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

  // First edit installs it at the front immediately — before the 500ms
  // autosave debounce fires, so this cannot be a save-side effect.
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(200);
  const frontEarly = await ed.evalJs("document.querySelector('#flow img')?.title ?? ''");
  assert.ok(frontEarly.endsWith(stemA), `first edit must front the flow before autosave, got ${frontEarly}`);
  await wait(1500);
  assert.ok((await ed.evalJs("document.querySelector('#flow img')?.title ?? ''")).endsWith(stemA), 'front must survive the autosave');

  // Specificity: opening the same older file from the FLOW and editing it
  // must NOT reorder — only browser arrivals promote on edit.
  const other = await ed.evalJs("(() => { const img = [...document.querySelectorAll('#flow img')].find(i => !i.title.endsWith(document.title.split(' — ').pop())); if (!img) return ''; img.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return img.title; })()");
  assert.ok(other.endsWith(stemB), `flow must offer the other capture, got ${other}`);
  await wait(1500);
  assert.equal(await ed.evalJs("document.title.split(' — ').pop()"), stemB, 'flow double-click must open it');
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(200);
  assert.ok((await ed.evalJs("document.querySelector('#flow img')?.title ?? ''")).endsWith(stemA), 'editing a flow-opened file must not reorder the flow');
  await wait(1500);
  assert.ok((await ed.evalJs("document.querySelector('#flow img')?.title ?? ''")).endsWith(stemA), 'flow-opened edit must stay put after autosave');
  ed.ws.close();
  edB.ws.close();
  br.ws.close();
}
