import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { captureAndOpen, connect, hotkey, kinds, launch, kill, stageDrag, wait, waitForPage } from '../harness.mjs';

// Windows' own flat `Screenshot YYYY-MM-DD hhmmss.png` files sit directly in
// the target folder (no screenshots/ segment). Opening one from the browser
// must install its base image, and editing it must keep it in the flow
// after relaunch (the video repro: grey canvas + red line only).
export default async function () {
  const edA = await captureAndOpen(300, 300, 700, 500);
  const stemA = await edA.evalJs("document.title.split(' — ').pop()");
  const fileA = await edA.evalJs(`[...document.querySelectorAll('#flow img')].find(i => i.title.endsWith('${stemA}')).title`);
  const targetRoot = path.dirname(path.dirname(path.dirname(fileA))); // target/screenshots/<date>/<stem>
  const legacyName = 'Screenshot 2025-06-20 004121.png';
  const legacy = path.join(targetRoot, legacyName);
  const canvasPng = path.join(targetRoot, 'canvases', legacyName.replace(/\.png$/i, '_canvas.png'));
  const canvasJson = canvasPng.replace(/\.png$/i, '.json');
  const backup = fs.existsSync(legacy) ? fs.readFileSync(legacy) : null;
  const backupMtime = backup ? fs.statSync(legacy).mtime : null;
  fs.copyFileSync(fileA, legacy);
  const old = new Date('2025-01-01T00:00:00');
  fs.utimesSync(legacy, old, old);
  try {
    // Open the legacy flat file from the browser root grid.
    await edA.evalJs("window.tinyshot.openBrowserWindow(); 'opened'");
    await wait(1500);
    const br = await connect(await waitForPage('browser'));
    await wait(1500);
    await br.evalJs("const s = document.getElementById('thumbSize'); s.value = '40'; s.dispatchEvent(new Event('input')); '40'");
    await wait(800);
    const found = await br.evalJs(`[...document.querySelectorAll('#grid .cell')].find(c => c.dataset.file.endsWith(${JSON.stringify(legacyName)}))?.dataset.file ?? ''`);
    assert.ok(found, `legacy flat file must be in the browser root grid, got ${found}`);
    await br.evalJs(`[...document.querySelectorAll('#grid .cell')].find(c => c.dataset.file.endsWith(${JSON.stringify(legacyName)}))?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'dbl'`);
    await wait(1500);
    const ed = await connect(await waitForPage('editor'));
    await wait(1500);
    assert.equal(await ed.evalJs("document.title.split(' — ').pop()"), legacyName, 'double-click must open the legacy file');
    assert.ok((await kinds(ed)).includes('base'), 'base image must be installed on open');

    // Edit it: it must join the flow at the front.
    await stageDrag(ed)('KeyR', 50, 50, 150, 110);
    await wait(1500);
    assert.ok((await ed.evalJs("document.querySelector('#flow img')?.title ?? ''")).endsWith(legacyName), 'edited legacy file must be at the front of the flow');
    ed.ws.close();
    edA.ws.close();
    br.ws.close();

    // Relaunch: a fresh capture C is freshest, the edited legacy file second
    // (canvas freshness), and re-opening it from the browser restores the
    // base image from the scene, not just the drawn rect.
    kill();
    launch();
    await wait(10000);
    hotkey();
    await wait(3000);
    const ed2 = await captureAndOpen(300, 300, 700, 500);
    const stems = await ed2.evalJs("[...document.querySelectorAll('#flow img')].slice(0, 3).map(i => i.title.split(/[\\\\/]/).pop()).join('|')");
    assert.ok(stems.split('|')[1] === legacyName, `edited legacy file must survive relaunch in the flow, got ${stems}`);
    await ed2.evalJs("window.tinyshot.openBrowserWindow(); 'opened'");
    await wait(1500);
    const br2 = await connect(await waitForPage('browser'));
    await wait(1500);
    await br2.evalJs("const s = document.getElementById('thumbSize'); s.value = '40'; s.dispatchEvent(new Event('input')); '40'");
    await wait(800);
    await br2.evalJs(`[...document.querySelectorAll('#grid .cell')].find(c => c.dataset.file.endsWith(${JSON.stringify(legacyName)}))?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'dbl'`);
    await wait(1500);
    await wait(1500);
    assert.equal(await ed2.evalJs("document.title.split(' — ').pop()"), legacyName, 'second browser double-click must open the legacy file');
    const restored = await kinds(ed2);
    assert.ok(restored.includes('base'), `scene restore must rebuild the base image, got ${restored}`);
    assert.ok(restored.includes('rect'), `scene restore must rebuild the drawn rect, got ${restored}`);
    ed2.ws.close();
    br2.ws.close();
  } finally {
    for (const p of [canvasPng, canvasJson]) {
      try { fs.rmSync(p, { force: true }); } catch { /* already gone */ }
    }
    try {
      if (backup) { fs.writeFileSync(legacy, backup); if (backupMtime) fs.utimesSync(legacy, backupMtime, backupMtime); }
      else fs.rmSync(legacy, { force: true });
    } catch { /* already gone */ }
  }
}
