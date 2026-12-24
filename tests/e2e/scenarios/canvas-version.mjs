import assert from 'node:assert';
import { captureAndOpen, kinds, launch, kill, hotkey, stageDrag, wait } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(900); // auto-save writes the scene
  const stem = await ed.evalJs("document.getElementById('fileName').textContent");
  const file = await ed.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith('${stem}')).title`);
  // Rewrite the scene as if a future Major (99.0.0) wrote it.
  await ed.evalJs(`(async () => { const s = JSON.parse(await window.tinyshot.readScene(${JSON.stringify(file)})); s.appVersion = '99.0.0'; await window.tinyshot.saveEditor({ file: ${JSON.stringify(file)}, dataUrl: window.tinyshotStage.toDataURL(), scene: JSON.stringify(s) }); return 'rewritten'; })()`);
  await wait(500);
  ed.ws.close();

  kill();
  launch();
  await wait(10000);
  hotkey();
  await wait(3000);
  const ed2 = await captureAndOpen(300, 300, 700, 500);
  await ed2.evalJs(`[...document.querySelectorAll('#flow img')].find((i) => i.title.endsWith('${stem}')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 'opened'`);
  await wait(1500);
  assert.deepEqual(await kinds(ed2), ['base'], 'breaking canvas must open the pristine original, not the old scene');
  const notice = await ed2.evalJs("JSON.stringify({ hidden: document.getElementById('incompatibleNotice').hidden, text: document.getElementById('incompatibleNotice').textContent })");
  assert.equal(JSON.parse(notice).hidden, false, 'incompatibility must be clearly indicated');
  assert.ok(JSON.parse(notice).text.includes('99.0.0'), 'notice must name the writing version');
  assert.equal(await ed2.evalJs(`window.tinyshot.readScene(${JSON.stringify(file)})`), null, 'old scene must be preserved away (suffixed), not left live');
  assert.equal(await ed2.evalJs(`window.tinyshot.hasCanvas(${JSON.stringify(file)})`), false, 'old flattened canvas must be preserved away too');
  // A fresh save starts a new canvas instance under the current version.
  await stageDrag(ed2)('KeyR', 50, 50, 150, 110);
  await wait(900);
  const scene = JSON.parse(await ed2.evalJs(`window.tinyshot.readScene(${JSON.stringify(file)})`));
  assert.equal(scene.format, 2);
  assert.notEqual(scene.appVersion, '99.0.0');
  assert.deepEqual(scene.items.map((i) => i.kind), ['base', 'rect']);
  ed2.ws.close();
}
