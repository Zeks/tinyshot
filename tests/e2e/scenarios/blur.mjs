import assert from 'node:assert';
import { captureAndOpen, stageDrag, kinds } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed)('KeyB', 50, 50, 150, 110);
  await assert.deepEqual(await kinds(ed), ['base', 'blur']);
  const info = JSON.parse(await ed.evalJs("JSON.stringify((() => { const layer = window.tinyshotStage.getLayers()[0]; const blur = layer.children.find(n => n.tinyshotKind === 'blur'); const base = layer.children.find(n => n.tinyshotKind === 'base'); return { size: [blur.width(), blur.height()], dataUrl: blur.attrs.image.src.startsWith('data:image/png'), differs: blur.attrs.image.src !== base.attrs.image.src }; })())"));
  assert.deepEqual(info.size, [100, 60]);
  assert.ok(info.dataUrl && info.differs, 'blur patch must be a distinct Gaussian-blurred image');
  ed.ws.close();
}
