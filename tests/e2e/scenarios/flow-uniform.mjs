import assert from 'node:assert';
import { captureAndOpen } from '../harness.mjs';

export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  const sizes = JSON.parse(await ed.evalJs("JSON.stringify([...document.querySelectorAll('#flow img')].map(i => { const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }))"));
  assert.ok(sizes.length >= 2, `expected >=2 flow tiles, got ${sizes.length}`);
  // Tiles share a height but keep their Ctrl+C crop aspect, so widths vary.
  assert.ok(sizes.every((s) => s[1] === sizes[0][1]), `flow tiles must share a height: ${JSON.stringify(sizes.slice(0, 4))}`);
  const after = JSON.parse(await ed.evalJs("const s = document.getElementById('flowSize'); s.value = '60'; s.dispatchEvent(new Event('input', { bubbles: true })); JSON.stringify([...document.querySelectorAll('#flow img')].map(i => { const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }))"));
  assert.ok(after.every((s) => s[1] === 60), `slider must resize all tiles to height 60: ${JSON.stringify(after.slice(0, 3))}`);
  ed.ws.close();
}
