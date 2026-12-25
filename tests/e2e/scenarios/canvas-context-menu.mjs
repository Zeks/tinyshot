import assert from 'node:assert';
import { captureAndOpen, kinds, key, stageDrag, wait } from '../harness.mjs';

// Right-click on a canvas element pops a native OS menu (Q64) with the
// typical element actions; Copy reuses copySelection(), so it stores a
// reference payload (base demoted to 'paste' ref) exactly like Ctrl+C.
// Right-click on empty canvas pops the paste/select-all menu instead.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500);
  await stageDrag(ed)('KeyR', 50, 50, 150, 110);
  await wait(900);
  assert.deepEqual(await kinds(ed), ['base', 'rect'], 'rect drawn');

  // Right-click the rect's top stroke (stroke-only shapes miss centre hits).
  const nodePoint = (type) => ed.evalJs(`(() => {
    const stage = window.tinyshotStage;
    const node = stage.getLayers()[0].children.find((n) => n.tinyshotKind === 'rect');
    const r = node.getClientRect({ relativeTo: stage });
    const rc = stage.container().firstElementChild.getBoundingClientRect();
    // Top-edge midpoint: on the stroke, away from the Transformer anchors.
    const cx = rc.left + stage.x() + (r.x + r.width / 2) * stage.scaleX();
    const cy = rc.top + stage.y() + (r.y + 2) * stage.scaleY();
    stage.container().firstElementChild.dispatchEvent(new MouseEvent('${type}', { clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
    return '${type}';
  })()`);
  const rightClickNode = () => nodePoint('contextmenu');
  // A real left click first (mousedown+mouseup+click): it clears the
  // post-draw suppressClick flag that would swallow the first contextmenu.
  await nodePoint('mousedown');
  await nodePoint('mouseup');
  await nodePoint('click');
  await wait(200);
  const lastMenu = async () => JSON.parse(await ed.evalJs("(async () => JSON.stringify(await window.tinyshot.lastContextMenu()))()"));
  const clickMenu = (label) => ed.evalJs(`window.tinyshot.activateMenuItem(${JSON.stringify(label)}); 'menu'`);
  const selCount = () => ed.evalJs("window.tinyshotStage.getLayers()[0].children.find(n => n.constructor.name === 'Transformer').nodes().length");

  await rightClickNode();
  await wait(300);
  const menu = await lastMenu();
  assert.equal(menu?.kind, 'canvas', `native menu must be the canvas menu: ${JSON.stringify(menu)}`);
  for (const want of ['Cut', 'Copy', 'Paste', 'Duplicate', 'Delete', 'Bring to Front', 'Send to Back', 'Undo', 'Redo']) {
    assert.ok(menu.labels.some((l) => l.startsWith(want)), `canvas menu missing ${want}: ${menu.labels}`);
  }
  assert.equal(await selCount(), 1, 'right-click must select the element');

  // Duplicate offsets a copy of the selection.
  await clickMenu('Duplicate');
  await wait(1200);
  assert.deepEqual(await kinds(ed), ['base', 'rect', 'rect'], 'Duplicate must add a copy');

  // Copy (menu) then Ctrl+V pastes just the rect — reference payload.
  await rightClickNode();
  await wait(300);
  await clickMenu('Copy');
  await wait(500);
  await key(ed)({ key: 'v', code: 'KeyV', ctrlKey: true });
  await wait(1500);
  assert.deepEqual(await kinds(ed), ['base', 'rect', 'rect', 'rect'], 'menu Copy must paste the selected rect only');

  // Delete via the menu removes the selection.
  await rightClickNode();
  await wait(300);
  await clickMenu('Delete');
  await wait(1200);
  assert.deepEqual(await kinds(ed), ['base', 'rect', 'rect'], 'menu Delete must remove the selection');

  // Empty canvas (top margin above the base) gets the empty-canvas menu.
  await ed.evalJs(`(() => {
    const stage = window.tinyshotStage;
    const rc = stage.container().firstElementChild.getBoundingClientRect();
    const coordW = stage.width() / stage.scaleX();
    const cx = rc.left + stage.x() + (coordW - 10) * stage.scaleX();
    const cy = rc.top + stage.y() + 10 * stage.scaleY();
    stage.container().firstElementChild.dispatchEvent(new MouseEvent('contextmenu', { clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
    return 'menu';
  })()`);
  await wait(300);
  const empty = await lastMenu();
  assert.equal(empty?.kind, 'canvas', `empty-canvas menu must be canvas: ${JSON.stringify(empty)}`);
  for (const want of ['Paste', 'Select All', 'Undo', 'Redo', 'Fit to Window', 'Actual Size']) {
    assert.ok(empty.labels.some((l) => l.startsWith(want)), `empty-canvas menu missing ${want}: ${empty.labels}`);
  }
  assert.ok(!empty.labels.some((l) => l.startsWith('Delete')), 'empty-canvas menu must not offer Delete');
  assert.equal(await selCount(), 0, 'right-click on empty canvas must clear the selection');
  ed.ws.close();
}
