import assert from 'node:assert';
import { captureAndOpen, kinds, key, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  const stem = await ed.evalJs("document.getElementById('fileName').textContent");
  const file = await ed.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith('${stem}')).title`);
  // External app: pixels only, no TinyShot chunk/payload.
  await ed.evalJs(`(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, 40, 30); await window.tinyshot.copyImage({ dataUrl: c.toDataURL() }); return 'copied'; })()`);
  await wait(500);
  await key(ed)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed), ['base', 'paste'], 'external pixels must paste as a paste node');
  await wait(900); // auto-save
  const scene = JSON.parse(await ed.evalJs(`window.tinyshot.readScene(${JSON.stringify(file)})`));
  const pasted = scene.items.find((i) => i.kind === 'paste');
  assert.ok(pasted, 'scene must contain the pasted item');
  assert.ok(pasted.ref?.stem.startsWith('upload_'), `paste must be a ref to an upload, got ${JSON.stringify(pasted.ref)}`);
  assert.equal(pasted.src, undefined, 'paste must not embed a base64 blob');
  assert.equal(pasted.width, 40);
  assert.equal(pasted.height, 30);
  // The upload file itself carries our meta: read its chunk straight off disk
  // (clipboard re-encoding drops ancillary chunks, so don't go via Ctrl+C/V).
  const chunk = await ed.evalJs(`(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, 40, 30); const up = await window.tinyshot.saveUpload(c.toDataURL()); return up ? await window.tinyshot.readChunk(up.file) : null; })()`);
  assert.ok(chunk, 'upload PNG must carry a TinyShot chunk');
  const parsed = JSON.parse(chunk);
  assert.equal(parsed.format, 2);
  assert.match(parsed.appVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(parsed.items[0].kind, 'paste');
  assert.ok(parsed.items[0].ref.stem.startsWith('upload_'));
  assert.equal(parsed.items[0].width, 40);
  assert.equal(parsed.items[0].height, 30);
  ed.ws.close();
}
