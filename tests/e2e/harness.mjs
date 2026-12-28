import { execFile, execSync } from 'node:child_process';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function launch() {
  // Kill EVERY TinyShot instance: installed (TinyShot.exe) AND dev (electron).
  // Killing only electron leaves the installed app holding the global hotkey,
  // so the dev overlay never appears. See docs/writing_tests.md #13.
  try { execSync('Get-Process TinyShot,electron -ErrorAction SilentlyContinue | Stop-Process -Force; exit 0', { shell: 'powershell.exe' }); } catch { /* none running */ }
  const child = execFile('cmd.exe', ['/d', '/s', '/c', 'npx electron . --remote-debugging-port=9222'], { cwd: process.cwd(), stdio: 'ignore' });
  child.unref();
  return child;
}

export function kill() {
  try { execSync('Get-Process TinyShot,electron -ErrorAction SilentlyContinue | Stop-Process -Force; exit 0', { shell: 'powershell.exe' }); } catch { /* already gone */ }
}

export function hotkey() {
  execSync("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^({PRTSC})')", { shell: 'powershell.exe' });
}

export async function targets() {
  const res = await fetch('http://127.0.0.1:9222/json');
  return res.json();
}

export async function waitForPage(substr, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const page = (await targets()).find((t) => t.type === 'page' && t.url.includes(substr));
      if (page) return page;
    } catch { /* CDP not up yet */ }
    await wait(250);
  }
  throw new Error(`page "${substr}" never appeared`);
}

export async function connect(page) {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION:', m.params.exceptionDetails.exception?.description);
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const myId = ++id; pending.set(myId, resolve);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
  const evalJs = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  await send('Runtime.enable');
  return { ws, send, evalJs };
}

export async function overlayPages() {
  return (await targets()).filter((t) => t.type === 'page' && t.url.includes('overlay'));
}

/** Dispatch a mouse drag on document.body (overlay). */
export const bodyDrag = (c) => async (x1, y1, x2, y2) => {
  await c.evalJs(`const fire = (type, x, y) => document.body.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true })); fire('mousedown', ${x1}, ${y1}); fire('mousemove', ${x2}, ${y2}); fire('mouseup', ${x2}, ${y2});`);
};

/** Dispatch a draw-tool drag on the Konva stage (editor). */
export const stageDrag = (c) => async (code, x1, y1, x2, y2) => {
  await c.evalJs(`(() => { const stage = window.tinyshotStage; const rc = stage.container().getBoundingClientRect(); const cont = stage.container(); const ev = (type, x, y) => cont.dispatchEvent(new MouseEvent(type, { clientX: rc.left + x, clientY: rc.top + y, bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '${code.slice(3).toLowerCase()}', code: '${code}', bubbles: true })); ev('mousedown', ${x1}, ${y1}); ev('mousemove', ${x2}, ${y2}); ev('mouseup', ${x2}, ${y2}); })()`);
};

/** Dispatch a keydown on document.body (editor hotkeys use e.code). */
export const key = (c) => async (opts) => {
  const fields = Object.entries(opts).map(([k, v]) => `${k}: ${typeof v === 'string' ? `'${v}'` : v}`).join(', ');
  await c.evalJs(`document.body.dispatchEvent(new KeyboardEvent('keydown', { ${fields}, bubbles: true }));`);
};

export const kinds = async (c) => JSON.parse(await c.evalJs(`JSON.stringify(window.tinyshotStage.getLayers()[0].children.filter(n => n.constructor.name !== 'Transformer').map(n => n.tinyshotKind))`));

export const baseSize = async (c) => JSON.parse(await c.evalJs(`JSON.stringify((() => { const b = window.tinyshotStage.getLayers()[0].children.find(n => n.tinyshotKind === 'base'); return [b.attrs.image.naturalWidth, b.attrs.image.naturalHeight]; })())`));

/** Drag on the first overlay page, accept, and return a connected editor. */
export async function captureAndOpen(x1, y1, x2, y2) {
  const page = await waitForPage('overlay');
  const c = await connect(page);
  await bodyDrag(c)(x1, y1, x2, y2);
  await c.evalJs("document.getElementById('btn-ok').click(); 'ok'");
  c.ws.close();
  const ed = await connect(await waitForPage('editor'));
  await wait(1500);
  return ed;
}
