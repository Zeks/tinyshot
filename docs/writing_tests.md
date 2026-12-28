# Writing tests

## Rule

- **Read this file before writing any test.** Every entry below is a
  framework-assumption failure that cost a debugging round.
- **Every time a test fails because of an incorrect assumption about the
  framework** (not because of the code under test), record it here before
  moving on: date, symptom, cause, mitigation. A fix without its entry is
  not done.

Format per entry: `## N. <short title> (YYYY-MM-DD)` — **Symptom**, **Cause**,
**Mitigation**.

## 1. Konva listens on `.konvajs-content`, not on `stage.container()` (2026-12-24)

**Symptom:** A synthetic `mousedown`/`mousemove`/`mouseup` drag on the stage
did nothing: `stage.getPointerPosition()` was `null`, no `dragstart`, and the
node stayed at its original position. The scenario failed with
"node must follow the pointer".

**Cause:** Konva binds its event listeners to the child div it creates
(`.konvajs-content`, appended inside the container), not to
`stage.container()` itself. Dispatching a `MouseEvent` on the container
bubbles *upward* only, so the child listeners never fire. (Draw-tool drags
still worked via the `canvasWrap` fallback listener in `tools.ts`, which is
why `stageDrag` in the harness seemed fine.)

**Mitigation:** Dispatch stage events on
`stage.container().firstElementChild` (the `.konvajs-content` div).
`mousemove`/`mouseup` may be dispatched anywhere that bubbles to `window`,
where Konva's `DragAndDrop` listens — but `mousedown` must land on the
content div.

## 2. `src/shared` is the source of truth; the renderer copy is generated (2026-12-24)

**Symptom:** Adding `stageSizeFor` to `src/renderer/shared/geometry.ts`
left the unit test failing with `stageSizeFor is not a function` and the
build failing with `TS2305: Module '"../shared/geometry.js"' has no exported
member 'stageSizeFor'`.

**Cause:** Unit tests import from `src/shared/geometry`, and
`scripts/copy-shared.mjs` (run by `npm run build`) overwrites
`src/renderer/shared/geometry.ts` from `src/shared/geometry.ts`. The
renderer copy is gitignored; editing it is editing a build artifact.

**Mitigation:** Edit only `src/shared/*.ts`. Run `npm.cmd run build` (which
re-copies) before any build-dependent check.

## 3. ESM imports on Windows need `file://` URLs (2026-12-24)

**Symptom:** A single-scenario runner importing
`from 'F:/tinyshot/tests/e2e/harness.mjs'` crashed immediately with
`ERR_UNSUPPORTED_ESM_URL_SCHEME` (`protocol 'f:'`).

**Cause:** Node's ESM loader only accepts `file:`, `data:` and `node:`
schemes; a bare Windows path is not a URL.

**Mitigation:** Use `'file:///F:/tinyshot/...'` or `pathToFileURL(...)`.
`tests/e2e/run.mjs` does the latter.

## 4. `tests/e2e/run.mjs` has no filter — it runs every scenario (2026-12-24)

**Symptom:** Running the runner to check one scenario launched Electron
for all 25+ scenarios (~2 min).

**Cause:** `run.mjs` iterates the whole `tests/e2e/scenarios/` directory;
there is no CLI filter.

**Mitigation:** For a single scenario, use a small runner that imports
`launch`/`kill`/`hotkey`/`wait` from `tests/e2e/harness.mjs` and imports
only the one scenario file (see AGENTS.md: full suite only when asked).

## 5. Konva drag position is absolute, recomputed every move (2026-12-24)

**Symptom:** Shifting the dragged node inside a `dragmove` handler had no
lasting effect — the node snapped back on the next `mousemove`.

**Cause:** `DragAndDrop._setDragPosition` sets the node to
`pointer - offset` captured at `dragstart`, every move. A handler-side
`position()` shift is overwritten next event. (Shifting *other* nodes
persists, which is why `dragBoundFunc` — shift the others, return the
shifted position — works for left/up expansion.)

**Mitigation:** To change where a drag lands, use `dragBoundFunc` and
return the adjusted position; never rely on mutating the dragged node in
`dragmove`.

## 6. Stroke-only shapes miss hit-tests at their centre (2026-12-24)

**Symptom:** A drag grabbed at a rect's centre moved the *base image*
underneath it (its `dragBoundFunc` pinned the base, the rect drifted
right/down) instead of the rect.

**Cause:** A `Konva.Rect` created with only `stroke` (no `fill`) hit-tests
only on its stroke band, not its interior. The centre grab fell through
to the node below.

**Mitigation:** Grab stroke-only shapes on their stroke (e.g. the top
edge, `(cx, top)`), and assert which node is selected/moved, not just
that *something* moved.

## 7. Container bounding rects are sub-pixel (2026-12-24)

**Symptom:** A rect drawn at integer container coords landed at `x: 49.5`
or `24.75` instead of `50` / `25`, failing exact-position asserts.

**Cause:** `getBoundingClientRect()` returns fractional px (window/layout
position), and stage coords are derived from `clientX - rc.left`, so the
drawn position inherits the fraction.

**Mitigation:** Assert drawn positions with a 1px tolerance, never
`deepEqual` on raw coordinates.

## 8. Flow tiles open on `click`, not `dblclick` (2026-12-25)

**Symptom:** `relaunch` failed with "relaunch must rebuild separate nodes,
not one flattened base" — the reopened file never opened, so `kinds`
stayed `['base']` from the fresh capture.

**Cause:** The test dispatched a synthetic `dblclick` on the flow tile,
but `makeFlowImg` in `persistence.ts` only listens for `click`
(a plain click opens the file; Ctrl/Shift clicks only select). No
handler fires on `dblclick`, so `openFile` never ran.

**Mitigation:** Dispatch `click` — assert current behaviour, not the
double-click habit. Verified: 3 consecutive passes.

## 9. Top-level `await` in `evalJs` returns `undefined` (2026-12-25)

**Symptom:** `JSON.parse(await ed.evalJs("JSON.stringify(await window.tinyshot.lastContextMenu())"))` failed with `"undefined" is not valid JSON`, and `await window.tinyshot.flowMenu(...); 'called'` returned `undefined` — even though the IPC call worked.

**Cause:** With `returnByValue` + `awaitPromise`, a bare top-level `await` expression in `Runtime.evaluate` unwraps to `undefined` through this harness; only an expression returning a promise (IIFE / `.then()`) unwraps correctly.

**Mitigation:** Wrap in `(async () => ... )()` (as `external-paste` already does).

## 10. Native `Menu.popup()` is modal in main (2026-12-25)

**Symptom:** `browser.mjs` hung forever after the right-click: the next `evalJs` never returned, the test never finished, and Electron had to be killed manually.

**Cause:** `Menu.popup()` blocks the main process until the menu is dismissed, so any following `ipcRenderer.invoke` (e.g. `menu:last`) never resolves. The DOM menu it replaced was not modal.

**Mitigation:** Dismiss the native popup with a CDP `Input.dispatchMouseEvent` click away before any further IPC (or activate an item via `menu:activate`).

## 11. Transformer anchors intercept corner hits; synthetic `click` alone doesn't clear `suppressClick` (2026-12-25)

**Symptom:** A synthetic `contextmenu` dispatched at a rect's top-left corner
fired the stage handler (not the node's), and the first `contextmenu` after a
`stageDrag` popped no menu at all (`lastContextMenu()` stayed `null`), even
though a `click` dispatch at the same point had "selected" the node.

**Cause:** `getIntersection` returns the topmost listening shape — the
Transformer's corner anchor Rect sits exactly on the corner point, so the
node never fires. Separately, Konva's `click` fires from `mouseup` with a
`ClickStartShape` recorded at `mousedown`; a bare `click` dispatch runs no
handler, so the post-draw `suppressClick` flag survived and the first
`contextmenu` handler swallowed it (second dispatch worked).

**Mitigation:** Hit stroke-only shapes at the top-edge midpoint (on the
stroke, away from anchors), and clear `suppressClick` with a real
`mousedown` + `mouseup` + `click` sequence, not a bare `click`.

## 12. `JSON.stringify` of a promise is `{}`, and an invalid accelerator throws (2026-12-25)

**Symptom:** `JSON.stringify((async () => ...)())` in `evalJs` returned
`{}` (and `[object Object]` when nested), and `saveSettings` with
`hotkey: 'ctrl+nosuchkey'` persisted the bad hotkey but the IPC never
returned, so the restore save never ran and the next launch had no
hotkey.

**Cause:** `JSON.stringify` runs synchronously on the promise, before it
resolves. Separately, `globalShortcut.register()` throws on an invalid
accelerator instead of returning `false`; only a valid-but-taken
accelerator returns `false`.

**Mitigation:** Put `JSON.stringify` inside the async function (or return
the object and let `returnByValue` carry it). Test `hotkeyOk` with a
valid-but-reserved accelerator (`ctrl+alt+delete`), and restore the real
hotkey in the same `evalJs`.

## 13. Killing only `electron` leaves installed TinyShot holding the hotkey (2026-12-28)

**Symptom:** A CDP repro hung at `waitForPage('overlay')` (20s timeout)
even though the dev Electron had launched fine — the overlay never
appeared after the `Ctrl+PrintScreen` hotkey.

**Cause:** The installed NSIS build
(`C:\Users\zeks\AppData\Local\Programs\TinyShot\TinyShot.exe`, process
name `TinyShot`) was still running and had registered the global hotkey
first. Q73's separate `userData` separates the single-instance lock, but
it does **not** separate the hotkey: the first registrant wins, so the
hotkey press went to the installed app and the dev overlay never opened.
`harness.mjs` `launch()`/`kill()` only did `Stop-Process electron`,
which is not enough.

**Mitigation:** Kill **every** TinyShot instance — installed
(`TinyShot`) and dev (`electron`) — before any test or manual launch,
and verify `Get-Process TinyShot,electron` prints nothing:
`Get-Process TinyShot,electron -ErrorAction SilentlyContinue | Stop-Process -Force`.
`harness.mjs` `launch()`/`kill()` now kill both process names; any
one-off script outside the harness must do it explicitly first
(recorded in `AGENTS.md`, Testing; decision Q76).
