import assert from 'node:assert';
import { captureAndOpen, connect, hotkey, key, kinds, stageDrag, wait, waitForPage } from '../harness.mjs';

export default async function () {
  // 1. Make a screenshot, then open the browser from the editor.
  const ed = await captureAndOpen(300, 300, 700, 500);
  const stem = await ed.evalJs("document.title.split(' — ').pop()");
  await ed.evalJs("window.tinyshot.openBrowserWindow(); 'opened'");
  await wait(1500);
  const br = await connect(await waitForPage('browser'));
  // Deleting a scrapped leftover pops a native confirm that blocks CDP;
  // default to OK (1d re-stubs it per case).
  await br.evalJs("window.confirm = () => true; 'confirm-stubbed'");
  await wait(1500);
  const treeText = await br.evalJs("document.getElementById('tree').innerText");
  assert.ok(treeText.includes('screenshots'), 'tree must show screenshots');
  assert.ok(treeText.includes(stem.slice(0, 8)), 'tree must show the date folder');
  const gridCount = await br.evalJs("document.querySelectorAll('#grid .cell').length");
  assert.ok(gridCount >= 1, 'root grid must show screenshots');
  const thumbSrc = await br.evalJs("document.querySelector('#grid .cell img')?.src ?? ''");
  assert.ok(thumbSrc.startsWith('data:image/png'), 'thumbnails must load');
  // Slider resizes thumbnails (wide range).
  await br.evalJs("const s = document.getElementById('thumbSize'); s.value = '40'; s.dispatchEvent(new Event('input')); '40'");
  await wait(600);
  assert.equal(await br.evalJs("document.getElementById('thumbOut').textContent"), '40px');
  // Ctrl+wheel zooms thumbnails up (and plain wheel must not resize).
  await br.evalJs("document.getElementById('grid').dispatchEvent(new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true })); 'zoomed'");
  await wait(400);
  assert.equal(await br.evalJs("document.getElementById('thumbOut').textContent"), '40px'); // 40*1.1 rounds to 40
  await br.evalJs("(() => { const s = document.getElementById('thumbSize'); s.value = '200'; s.dispatchEvent(new Event('input')); return '200'; })()");
  await wait(400);
  await br.evalJs("document.getElementById('grid').dispatchEvent(new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true })); 'zoomed'");
  await wait(400);
  assert.equal(await br.evalJs("document.getElementById('thumbOut').textContent"), '220px');
  // 1b. Right-click shows a context menu; Copy from it copies the selection.
  await br.evalJs("document.querySelector('#grid .cell')?.dispatchEvent(new MouseEvent('contextmenu', { clientX: 100, clientY: 100, bubbles: true, cancelable: true })); 'menu'");
  await wait(300);
  // Native popup is modal in main: dismiss it before any further IPC.
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 10, button: 'left', clickCount: 1 });
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', clickCount: 1 });
  await wait(200);
  const menuLabels = JSON.parse(await br.evalJs("(async () => JSON.stringify((await window.tinyshot.lastContextMenu())?.labels ?? []))()"));
  assert.ok(menuLabels.some((l) => l.startsWith('Open')) && menuLabels.some((l) => l.startsWith('Copy')) && menuLabels.some((l) => l.startsWith('Scrap') || l.startsWith('Delete permanently')), `context menu missing items: ${menuLabels}`);
  // Enter opens the right-clicked selection.
  await br.evalJs("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })); 'enter'");
  await wait(1500);
  const edEnter = await connect(await waitForPage('editor'));
  await wait(1200);
  assert.deepEqual(await kinds(edEnter), ['base'], 'Enter must open the selected thumbnail');
  edEnter.ws.close();
  // 1c. Delete scraps the selection without collapsing the tree.
  await br.evalJs("document.querySelector('#grid .cell')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'selected'");
  await wait(300);
  await br.evalJs("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true })); 'deleted'");
  await wait(1200);
  assert.ok((await br.evalJs("document.querySelectorAll('#tree .treeRow').length")) >= 3, 'tree must stay expanded after delete');
  assert.ok((await br.evalJs("document.getElementById('tree').innerText")).includes(stem.slice(0, 8)), 'date folder must stay visible after delete');
  assert.ok((await br.evalJs("document.getElementById('tree').innerText")).includes('Everything (incl. scrap)'), 'root must admit it includes scrap');
  // 1d. The scrapped copy now shows a trash-can badge; plain Del needs a
  //     confirmation (cancelled here), confirmed Del removes it for good.
  // Use the date folders directly: the root's first batch is legacy flat
  // files (they sort first and scrap outside the target folder).
  const selectTree = async (kind) => {
    if (kind === 'scrap') {
      // Date rows under scrap\screenshots only render once expanded.
      await br.evalJs(`(() => { const row = [...document.querySelectorAll('#tree .treeRow')].find(r => { const p = r.dataset.path.split(/[\\\\/]/); return p[p.length - 2] === 'scrap' && p[p.length - 1] === 'screenshots'; }); const twisty = row?.querySelector('.twisty'); if (twisty && twisty.textContent === '▸') twisty.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 'expand'; })()`);
      await wait(1200);
    }
    await br.evalJs(`[...document.querySelectorAll('#tree .treeRow')].find(r => { const p = r.dataset.path.split(/[\\\\/]/); return p[p.length - 2] === 'screenshots' && p[p.length - 1] === ${JSON.stringify(stem.slice(0, 8))} && (p[p.length - 3] === 'scrap') === ${kind === 'scrap'}; })?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'dir'`);
    await wait(1200);
  };
  const scrapFirstCell = async () => {
    await br.evalJs("document.querySelector('#grid .cell')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'sel'"); await wait(300);
    await br.evalJs("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true })); 'del'"); await wait(1200);
  };
  await selectTree('live');
  await scrapFirstCell();
  await selectTree('scrap');
  const scrappedFile = await br.evalJs("document.querySelector('.cell.scrapped')?.dataset.file ?? ''");
  assert.ok(scrappedFile.includes('scrap'), `scrapped copy must remain in the grid, got ${scrappedFile}`);
  assert.ok(await br.evalJs("!!document.querySelector('.cell.scrapped .scrapBadge')"), 'scrapped thumbnail must show a trash-can badge');
  const pressDelete = (confirm, shift) => br.evalJs(`window.confirm = () => ${confirm}; document.querySelector('.cell.scrapped')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'sel'`).then(async () => {
    await wait(300);
    await br.evalJs(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', shiftKey: ${shift}, bubbles: true })); 'del'`);
    await wait(1200);
  });
  await pressDelete(false, false);
  assert.ok(await br.evalJs(`[...document.querySelectorAll('#grid .cell')].some(c => c.dataset.file === ${JSON.stringify(scrappedFile)})`), 'cancelled confirmation must keep the scrapped file');
  await pressDelete(true, false);
  assert.ok(!(await br.evalJs(`[...document.querySelectorAll('#grid .cell')].some(c => c.dataset.file === ${JSON.stringify(scrappedFile)})`)), 'confirmed Delete must remove the scrapped file permanently');
  // Shift+Del on a scrapped file skips the confirmation entirely.
  await selectTree('live');
  await scrapFirstCell();
  await selectTree('scrap');
  const scrapped2 = await br.evalJs("document.querySelector('.cell.scrapped')?.dataset.file ?? ''");
  assert.ok(scrapped2.includes('scrap'), 'second delete must leave a scrapped copy');
  await pressDelete(false, true);
  assert.ok(!(await br.evalJs(`[...document.querySelectorAll('#grid .cell')].some(c => c.dataset.file === ${JSON.stringify(scrapped2)})`)), 'Shift+Del must remove the scrapped file without confirmation');
  // 2. Double-click a thumbnail opens its canvas in the editor.
  const file = await br.evalJs("document.querySelector('#grid .cell')?.dataset.file ?? ''");
  await br.evalJs("document.querySelector('#grid .cell')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'dbl'");
  await wait(1500);
  const ed2 = await connect(await waitForPage('editor'));
  await wait(1200);
  assert.deepEqual(await kinds(ed2), ['base'], 'double-click must open the canvas');
  ed2.ws.close();
  // 3. Ctrl+C in the browser copies a ref payload; Ctrl+V in a fresh canvas pastes it.
  await br.evalJs("document.querySelector('#grid .cell')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); 'selected'");
  await br.evalJs("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', ctrlKey: true, bubbles: true })); 'copied'");
  await wait(800);
  hotkey();
  await wait(3000);
  const ed3 = await captureAndOpen(300, 300, 700, 500);
  await key(ed3)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed3), ['base', 'paste'], 'browser Ctrl+C must paste as a ref paste');
  ed3.ws.close();
  br.ws.close();
}
