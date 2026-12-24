import assert from 'node:assert';
import { captureAndOpen, wait } from '../harness.mjs';

// Zooming must not break canvas-size logic: the container is coord size x
// zoom, boundDrag counter-shifts stage.position (clamped at -PAD*zoom, with
// extra symmetric growth absorbing the clamp), and converts Konva's
// absolute (display) coords to local stage coords. Dragging at 50% and
// 200% must track the pointer, keep the base inside, and keep the anchor
// at the coord center.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  const q = () => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; const b = s.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); const a = s.getLayers()[1].children[0]; const cw = s.width() / s.scaleX(), ch = s.height() / s.scaleY(); return { scale: s.scaleX(), pos: [s.x(), s.y()], base: [b.x(), b.y()], anchorDisp: [s.x() + a.x() * s.scaleX(), s.y() + a.y() * s.scaleY()], atCenter: Math.abs(a.x() - cw / 2) < 1 && Math.abs(a.y() - ch / 2) < 1, baseDisp: [s.x() + b.x() * s.scaleX(), s.y() + b.y() * s.scaleY()] }; })())`);
  const ev = (type, x, y) => ed.evalJs(`(() => { const s = window.tinyshotStage; const rc = s.container().firstElementChild.getBoundingClientRect(); s.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: rc.left + ${x}, clientY: rc.top + ${y}, bubbles: true })); return 'x'; })()`);
  const disp = (sx, sy) => ed.evalJs(`JSON.stringify((() => { const s = window.tinyshotStage; return [s.x() + ${sx} * s.scaleX(), s.y() + ${sy} * s.scaleY()]; })())`);
  const zoomTo = (sc) => ed.evalJs(`(() => { const s = window.tinyshotStage; const cw = s.width() / s.scaleX(), ch = s.height() / s.scaleY(); s.scale({ x: ${sc}, y: ${sc} }); s.width(Math.round(cw * ${sc})); s.height(Math.round(ch * ${sc})); s.position({ x: 0, y: 0 }); s.batchDraw(); return 'zoomed'; })()`);

  const drag = async (sc, targets) => {
    await zoomTo(sc);
    const before = JSON.parse(await q());
    const [gx, gy] = JSON.parse(await disp(before.base[0] + 100, before.base[1] + 50));
    const grabOffset = [gx - before.baseDisp[0], gy - before.baseDisp[1]];
    await ev('mousedown', gx, gy);
    for (const [sx, sy] of targets) {
      const [dx, dy] = JSON.parse(await disp(sx, sy));
      await ev('mousemove', dx, dy);
      await wait(150);
      const a = JSON.parse(await q());
      assert.ok(a.base[0] >= 19 && a.base[1] >= 19, `base must stay inside at ${sc}x, got (${a.base[0]},${a.base[1]})`);
      assert.ok(a.atCenter, `anchor must stay at the stage/container center at ${sc}x`);
      assert.ok(a.pos[0] >= -20 * sc && a.pos[1] >= -20 * sc, `stage.position must stay within PAD*zoom of 0 while growing at ${sc}x (the node vanishes at the container edge), got ${JSON.stringify(a.pos)}`);
      // Within PAD*zoom of the pointer (growth shifts it by at most the pad
      // at the container edge) and never outside the container.
      assert.ok(a.baseDisp[0] >= -1 && a.baseDisp[1] >= -1, `base must never display outside the container at ${sc}x, got ${JSON.stringify(a.baseDisp)}`);
      assert.ok(Math.abs(a.baseDisp[0] - (dx - grabOffset[0])) <= 40 * sc + 1 && Math.abs(a.baseDisp[1] - (dy - grabOffset[1])) <= 40 * sc + 1, `base must track the pointer at ${sc}x: baseDisp ${JSON.stringify(a.baseDisp)} vs pointer (${dx},${dy}) offset ${JSON.stringify(grabOffset)}`);
    }
    await ev('mouseup', ...(JSON.parse(await disp(targets.at(-1)[0], targets.at(-1)[1]))));
    await wait(300);
  };

  // Zoomed out: drag left/up to the stage origin, gradually.
  await drag(0.5, [[300, 50], [200, 30], [100, 30]]);
  // Zoomed in: drag right/down past the stage edge.
  await drag(2, [[800, 600], [1500, 1200], [2500, 2000]]);
  ed.ws.close();
}
