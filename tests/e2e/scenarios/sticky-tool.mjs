import assert from 'node:assert';
import { captureAndOpen, kinds, wait } from '../harness.mjs';

// Draw tools stay ticked after finishing a draw, so a second drag draws
// another one without reclicking the button (or re-pressing its key).
// Esc resets the current instrument back to selection.
export default async function () {
  const ed = await captureAndOpen(300, 300, 700, 500); // base 400x200
  // Raw drag with no keydown: only the wrap fallback starts the draw,
  // exactly as a second stroke after the first would.
  const rawDrag = (x1, y1, x2, y2) => ed.evalJs(`(() => { const stage = window.tinyshotStage; const rc = stage.container().getBoundingClientRect(); const cont = stage.container(); const ev = (type, x, y) => cont.dispatchEvent(new MouseEvent(type, { clientX: rc.left + x, clientY: rc.top + y, bubbles: true })); ev('mousedown', ${x1}, ${y1}); ev('mousemove', ${x2}, ${y2}); ev('mouseup', ${x2}, ${y2}); })()`);
  const toolState = (tool) => ed.evalJs(`JSON.stringify((() => { const bs = [...document.querySelectorAll('[data-tool="${tool}"]')]; const b = bs.find((x) => x.hasAttribute('aria-pressed')) ?? bs[0]; return { active: b.classList.contains('active'), pressed: b.getAttribute('aria-pressed') }; })())`);
  const esc = () => ed.evalJs(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 'esc'`);
  const assertTool = async (tool, on, what) => {
    const s = JSON.parse(await toolState(tool));
    assert.equal(s.active, on, `${what}: ${tool} must be ${on ? 'active' : 'inactive'}, got ${JSON.stringify(s)}`);
    if (s.pressed !== null) assert.equal(s.pressed, on ? 'true' : 'false', `${what}: ${tool} aria-pressed must be ${on}, got ${JSON.stringify(s)}`);
  };

  // Arrows: click the button once, draw twice.
  await ed.evalJs(`document.querySelector('[data-tool="arrow"]').click(); 'clicked'`);
  await assertTool('arrow', true, 'after clicking arrow');
  await rawDrag(200, 200, 300, 300);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'arrow'], 'first arrow drawn');
  await assertTool('arrow', true, 'after finishing first arrow');
  await rawDrag(400, 200, 500, 300);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'arrow', 'arrow'], 'second arrow drawn without reclicking');
  await assertTool('arrow', true, 'after finishing second arrow');

  // Esc back to selection: a plain drag must not draw.
  await esc();
  await assertTool('arrow', false, 'after Esc');
  await assertTool('select', true, 'after Esc');
  await rawDrag(200, 500, 300, 600);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'arrow', 'arrow'], 'drag after Esc must not draw');

  // Shapes via the split button: same stickiness.
  await ed.evalJs(`document.getElementById('shapeMain').click(); 'clicked'`);
  await assertTool('rect', true, 'after clicking shape button');
  await rawDrag(200, 100, 300, 180);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'arrow', 'arrow', 'rect'], 'first rect drawn');
  await assertTool('rect', true, 'after finishing first rect');
  await rawDrag(400, 100, 500, 180);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'arrow', 'arrow', 'rect', 'rect'], 'second rect drawn without reclicking');
  await esc();
  await assertTool('select', true, 'after Esc from rect');

  // Text: commit keeps the tool ticked, Esc in the textarea cancels.
  await ed.evalJs(`document.querySelector('[data-tool="text"]').click(); 'clicked'`);
  await rawDrag(200, 500, 350, 540);
  await wait(300);
  await ed.evalJs(`(() => { const ta = document.querySelector('.textEdit'); ta.value = 'hi'; ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 'typed'; })()`);
  await wait(300);
  assert.deepEqual(await kinds(ed), ['base', 'arrow', 'arrow', 'rect', 'rect', 'text'], 'text committed');
  await assertTool('text', true, 'after committing text');
  await esc();
  await assertTool('select', true, 'after Esc from text');
  ed.ws.close();
}
