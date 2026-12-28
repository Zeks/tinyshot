# TinyShot — Design Document

> **This is the design document.** `docs/tinyshot-decisions.md` is the historical
> Q-log it was recreated from; when they disagree, **this document wins** until
> a new decision supersedes it. Per `AGENTS.md`, read this before starting any
> work, and update it in the same commit as any change, introduction, or
> removal of a direction or feature.
>
> Baseline: `master` @ `42df014` (2026-12-25), 126 commits.
> Recreated from: the Q-log (`7344b77`…`122f074`), every code commit that
> changed behaviour, and the code itself at baseline. Where code and a
> recorded decision disagree, the disagreement is stated explicitly — do not
> silently "fix" either side.

## How to read this document

- **Decided** — the user chose it (verbatim wording quoted where given).
  Treat as binding; do not reverse it from code or taste.
- **Decided (Recommended)** — an agent recommendation the user accepted by
  committing it. Binding, but weaker than a verbatim decision.
- **Revised** — a decision replaced by a later one. The old text is kept only
  where it explains the change.
- **Code-only** — behaviour exists in code/commits but was never explicitly
  recorded. It is the de-facto decision until the user confirms or changes it;
  flag it as such, do not present it as a user decision.
- **Assumed** — still not asked. Code may already embody a guess; do not
  treat the guess as decided.
- **Evidence** — `file:line` at baseline, plus the commit(s) that introduced
  the behaviour. Evidence proves what the code does, not what was decided.

---

## 1. Product intent

TinyShot is a personal, tray-resident screenshotter for Windows 11 first
(Linux later, no macOS). Press a global hotkey, drag a region, and annotate /
collage the capture in a canvas editor before it is saved — without ever
altering the pristine original.

The driving constraint, in the user's words (`7344b77`, Q1):

> tech must support canvas extension later since I want to compose multiple
> screenshots from something line a flow element on the bottom of the post
> screenshot window keeping the recent screenshots for grabbing them and
> collaging

So the editor is not a one-shot annotator: it is a collage canvas fed by a
recent-screenshots **flow strip** below it, where a screenshot can be put up,
copied, and dropped onto another canvas as a separate draggable element.

**Status:** Decided. **Evidence:** flow strip in `src/renderer/editor/index.html`
and `persistence.ts`; collage paste in `clipboard.ts`.

---

## 2. Decision register

| # | Decision | Status |
|---|---|---|
| Q1 | Electron + Konva (not Fabric) | Decided; narrowed by code |
| Q2 | Windows 11 first; Linux later; no macOS | Decided |
| Q3 | Default hotkey `Ctrl+PrintScreen`, rebindable | Decided; warn-if-taken only in console |
| Q4 | Capture spans all displays, stitched | Revised: one window → one window per display |
| Q5 | Re-drag: single click on rectangle icon | Decided; top-left fixed — **contradicted** (see Q5) |
| Q6 | Save behaviour | **Superseded** by Q28 |
| Q7 | Shapes/Arrows dropdowns, rect/ellipse/simple arrow only | Decided; Arrows is a button, not a dropdown |
| Q8 | Erase = drag rectangle → transparent | Decided |
| Q9 | Blur = Gaussian, radius 8px | Revised (was pixelate) |
| Q10 | Portable exe only; no installer, no auto-update | Superseded by Q72 |
| Q11 | Flow click replaces the single canvas; state preserved per file | Decided |
| Q12 | `Ctrl+C` copies the current edited canvas | Decided; flow `Ctrl+C` refined by Q35 |
| Q13 | Paste at native size, top-left at cursor | Decided |
| Q14 | Flow: recent 100, size slider below it | Decided; order/thumbs refined by Q27/Q35 |
| Q15 | Pasted elements: drag, corner resize (keep aspect), Delete | Decided |
| Q16 | **Every** item draggable, resizable, deletable; blur/erase non-destructive | Decided |
| Q17 | Canvas accommodates all elements | Revised repeatedly; see §5 |
| Q18 | Modern, safe, tested-at-birth code | Decided |
| Q19 | Performance optimality unless complexity explodes | Decided |
| Q20 | npm supply-chain safety is paramount | Decided |
| Q21 | Code cleanliness is a first-class concern | Decided |
| Q22 | Push only on user request | Decided |
| Q23 | Feature branches; ask before merging | Decided |
| Q24 | Canvas format versioning, Major-only breaking | Decided |
| Q25 | External pastes become `uploads/` refs | Decided |
| Q26 | Screenshot browser window | Decided; refined by Q37 |
| Q27 | Browser arrivals join the flow only on first edit | Decided |
| Q28 | Originals untouched; `_canvas` + scene; auto-save; Save As | Code-only (supersedes Q6) |
| Q29 | Frozen snapshot + real cursor bitmap | Code-only |
| Q30 | Initial stage 1.5× clamped 1500–6000; 6000px cap | Code-only (revises Q17) |
| Q31 | View memory per file; stage size in scene | Code-only |
| Q32 | Undo/redo, zoom 25–400%, Fit/100%, Shift-drag pan | Code-only |
| Q33 | Text growth; sticky tools until Esc | Code-only |
| Q34 | Group drag, multi-select, `Ctrl+A` | Code-only |
| Q35 | Flow copy = canvas; live thumbs; click to open | Code-only |
| Q36 | Durability: unique captures, atomic queued saves, close-flush | Code-only |
| Q37 | Browser delete/permanent delete, Ctrl+wheel thumbs | Code-only |
| Q38 | Process: design document updated in the same commit | Decided (`42df014`) |
| Q39 | Original + actions model: canvas = `{ref}` + items; `_canvas.png` derived only | Decided (by commit) |
| Q40 | Single-instance lock | Code-only |
| Q41 | Startup fold of stray `canvases/` into target | Code-only |
| Q42 | Tray “Open Editor” falls back to most-recent | Code-only |
| Q43 | Overlay focuses window nearest current cursor | Code-only |
| Q44 | Control block anchored at release point, clamped | Code-only |
| Q45 | Cursor fallbacks (32×32 arrow + polygon) | Code-only |
| Q46 | Flow context menu entries | Code-only |
| Q47 | Browser context menu entries | Code-only |
| Q48 | Browser sort: basename descending; tree alphabetical | Code-only |
| Q49 | Browser thumbs: 16:10 cover; cache >500; batch 24–200 | Code-only |
| Q50 | Flow 16:9 tiles — superseded by Q35, never recorded | Code-only (superseded) |
| Q51 | “Shift canvas once per drag” — obsolete pre-anchor model | Code-only (obsolete) |
| Q52 | Hidden scrollbars on canvas + filmstrip | Code-only |
| Q53 | Filename in window title; non-scrollable toolbar | Code-only |
| Q54 | Button micro-animations (hover lift / press shrink / pop) | Code-only |
| Q55 | Browser chrome: header, grey sidebar, card grid | Code-only |
| Q56 | Editor toolbar: icon groups, split-dropdown Shapes | Code-only |
| Q57 | Window sizes: browser 1100×760, settings 480×440 | Code-only |
| Q58 | Caps: iTXt 10 MB; scene items 10,000; coords 100,000 | Code-only |
| Q59 | Debounces/timeouts: 120 ms thumbs; 3 s close-flush | Code-only |
| Q60 | Initial placeholder stage 800×600 | Code-only |
| Q61 | Fit zoom `max` of ratios — known defect (fixed by Q68) | Decided (2026-12-25) |
| Q62 | Overlay covers full display bounds, not work area | Decided (2026-12-25) |
| Q63 | Scrollwheel over the flow scrolls the flow horizontally | Decided (2026-12-25) |
| Q64 | Context menus are native OS menus (Menu.popup) | Decided (2026-12-25) |
| Q65 | Canvas element right-click context menu; Copy = ref + actions | Decided (2026-12-25) |
| Q66 | Selection opacity slider below the selection, right-edge aligned | Decided (2026-12-25) |
| Q67 | Tray “Open Managed Folder” opens the `targetFolder` root | Decided (2026-12-25) |
| Q68 | Fit zoom uses the `min` of the two ratios | Decided (2026-12-25) |
| Q69 | Editor flow slider persists on `change` | Decided (2026-12-25) |
| Q70 | Hotkey-taken warning in the Settings status | Decided (2026-12-25) |
| Q71 | Cursor toggle in Settings (default for captures) | Decided (2026-12-25) |
| Q72 | NSIS installer asks for the screens folder, seeds `settings.json` | Decided (2026-12-25) |
| Q74 | Draw-tool drag-kill is applied at node birth, not only at toggle | Decided (2026-12-25) |
| Q75 | Flow “Flatten copy” writes pixel backup under `flattened/`, mirroring layout | Decided (2026-12-25) |
| Q76 | Before any test run, kill both installed and dev app processes | Decided (2026-12-25) |
| Q77 | Overlay drag never creates a native text/image selection (blue highlight) | Decided (2026-12-28) |
| Q78 | Hovering a window previews its bounds; a click snaps to it | Decided (2026-12-28) |
| Q79 | Fresh capture opens the editor fullscreen, screenshot fitted fully visible | Decided (2026-12-28) |
| Q80 | Reinstall prefills the screens folder from an existing install's `settings.json` | Decided (2026-12-28) |

---

## 3. Platform, stack & distribution

### Q1 — Electron + Konva
**Decision:** Electron + Konva/Fabric (Recommended), narrowed by code to
**Konva only**. `package.json` has a single runtime dependency,
`konva 9.3.22`; Konva is loaded as a UMD global with a type-only import
(`1f1fe76`, `src/renderer/editor/context.ts`). Renderer code compiles as ES
modules; main/preload as CommonJS.

### Q2 — Windows 11 first
**Decision:** Linux and Windows only; Windows 11 first. No macOS. Linux
(X11 vs Wayland) is deferred until Windows 11 works and must not block v1.
**Current state:** Windows-only in practice — the cursor grabber is a
PowerShell/Win32 daemon (`src/main/cursor.ts`), distribution is
`electron-builder --win nsis` (`package.json:12`, Q72). No Linux work exists.

### Q10 — Portable exe only
**Decision:** Portable zip/exe only. No installer, no auto-update in v1.
Unzip and run; the app starts in the tray and stays there on
`window-all-closed` (`src/main/index.ts:50-52`). **Evidence:**
`npm run dist` → `electron-builder --win portable`, output `release/`,
`appId com.tinyshot`, version `0.1.0`. No zip target exists (exe only).
**Superseded by Q72** (NSIS installer; portable target dropped).

### Q72 — NSIS installer with a screens-folder page
**Decision:** `npm run dist` → `electron-builder --win nsis`
(`package.json:12`, `build.win.target: "nsis"`), wizard-style
(`oneClick: false`, installation directory changeable, desktop shortcut).
`build/installer.nsh` (`nsis.include`) adds a custom page after the
install-directory page asking which folder to keep screens in (default
`%USERPROFILE%\Pictures\Screenshots`, Browse via
`nsDialogs::SelectFolderDialog`), then `customInstall` creates that folder
and seeds `userData/settings.json` with the chosen `targetFolder` (plus
the other defaults) — **always**, in both `%APPDATA%\TinyShot` and
`%ProgramData%\TinyShot`, so the page choice wins on every install and
either install mode finds its seed. (Revised 2026-12-25: seeding only
where `settings.json` did not exist let a stale dev-run file survive —
the app then kept reading its `Pictures\Screenshots` default despite
the installer page.) Silent installs skip the page and use the default.
No auto-update.
**Evidence:** `release/TinyShot Setup 0.1.0.exe` (116 MB, unsigned);
silent `/S /currentuser` install verified to write both seed files;
interactive reinstall over an existing `E:\testshots` seed verified to
overwrite it with the page's `Pictures\Screenshots`.

### Q73 — Dev and installed builds use separate `userData`
**Decision:** when `!app.isPackaged`, `src/main/index.ts` calls
`app.setPath('userData', %APPDATA%\tinyshot-dev)` before `whenReady`,
so dev runs (and the e2e suite) never touch the installed app's
`%APPDATA%\TinyShot\settings.json`. Packaged builds keep the default
`userData` (`%APPDATA%\TinyShot` per-user, `%ProgramData%\TinyShot`
per-machine). This also separates the single-instance lock, so dev
and installed can run side by side. Q72's always-seed is still needed
for the per-machine seed and for reinstalls.
**Evidence:** dev launch + `settings:save` via CDP wrote
`%APPDATA%\tinyshot-dev\settings.json` (flowThumbSize 200) while
`%APPDATA%\TinyShot\settings.json` was untouched.

### Q74 — Draw-tool drag-kill survives canvas switch (Decided 2026-12-25)
**Decision:** `setTool`'s drag-kill (`n.draggable(t === 'select')` on
`layer.children`, Q7) is only a toggle-time snapshot: a canvas switch
destroys and rebuilds every node with `draggable: true`, resurrecting
dragging under a draw tool (a drag from inside the screenshot both drew
an arrow and dragged it). So every node born after the toggle re-kills
itself from the current `state.tool` at birth: `scene.ts` `rebuild()`,
`persistence.ts` `loadBaseImage()`, and the pixel-paste path in
`clipboard.ts` (`node.draggable(state.tool === 'select')`).
**Evidence:** `tests/e2e/scenarios/draw-tool-survives-switch.mjs`.

### Q75 — Flow “Flatten copy” (Decided 2026-12-25)
**Decision:** the flow right-click menu gains **Flatten copy** (after
Copy original, multi-select aware). It writes the *current canvas as
pixels only* — the `_canvas.png` bytes, live-flushed first when the
open file is among the targets — to `flattened/`, mirroring the source
layout exactly: `screenshots/YYYYMMDD/<stem>.png` →
`flattened/screenshots/YYYYMMDD/<stem>.png` (same subfolders, same file
name, no `_canvas` suffix; uploads and legacy flat files mirror the
same way). With no canvas yet, the pristine original is the pixels.
Re-flattening overwrites. Afterwards the copy is revealed in the file
browser: `explorer.exe /select,<file>` opens its folder with the file
selected (last written copy wins on a multi-select;
`shell.showItemInFolder` opened no window in this Electron/Win11
combo). This is a manual backup for work the user
considers valuable, not a generic backup: nothing reads from
`flattened/`, and it is pruned from the browser tree like `canvases/`.
**Evidence:** `tests/e2e/scenarios/flatten-copy.mjs`,
`tests/naming.test.ts` (`flattenedPathFor`).

### Q76 — Kill both app versions before running tests (Decided 2026-12-25)
**Decision:** before running any test (unit, e2e, or a manual launch),
make sure neither the installed TinyShot nor the dev Electron build is
running — kill both first. A leftover process holds the single-instance
lock (Q73) and the hotkey, so the new launch exits silently and the
overlay never appears, masquerading as a test failure.
**Evidence:** `flatten-copy.mjs` hung at `waitForPage('overlay')` until
stale processes were cleared.

### Q77 — Overlay drag creates no native selection (Decided 2026-12-28)
**Decision:** while dragging the capture rectangle, the overlay must
never show the browser's blue text/image selection highlight. A smooth
drag right, then back left-up with the button held, created a native
`Range` selection (`getSelection().type === 'Range'`, ~45% of the frame
blue) as the pointer crossed the re-painted dim layers. So the overlay
is non-selectable (`user-select: none` everywhere, `draggable="false"`
images, `pointer-events: none` on the `.dim` layers), the local
`mousedown` is `preventDefault()`-ed and `dragstart` is suppressed, and
`handleMouse` clears `window.getSelection()` on every
mousedown/mousemove/mouseup (local and broadcast). **Evidence:**
`tests/e2e/scenarios/no-blue-selection.mjs` (real CDP input, ~10 px
steps, button never released between legs).

### Q78 — Hover window-snap (Decided 2026-12-28)
**Decision:** in area-selection mode, hovering a top-level window previews
its bounds as the selection (actions hidden); a click without dragging
(under 4px) commits it and shows the actions, and a real drag past the
threshold is a freehand rectangle as before. The window list is a
hotkey-time snapshot (`EnumWindows`, topmost first, physical px converted
to virtual-screen DIP with each window's own DPI, `DWMWA_EXTENDED_FRAME_BOUNDS`,
cloaked/minimised/untitled/TinyShot's own windows excluded), taken before
the overlay windows show. **No PowerShell at runtime:** PowerShell
`Add-Type` compiles C# via `csc.exe` in `%TEMP%`, which Kaspersky PDM
flags as `Exploit.Win32.Generic`, so the enumeration is a precompiled
`build/TopWindows.exe` (`scripts/make-topwindows.mjs`, shipped as
`extraResources`). **Evidence:** `tests/e2e/scenarios/hover-window.mjs`
(real CDP input, injected window list) plus the unit tests for
`windowRectToViewport`/`rectContains`.

### Q3 — Default hotkey
**Decision:** `Ctrl+PrintScreen` (`ctrl+printscreen`), rebindable in Settings
by pressing keys. **Current state:** default in `src/shared/settings.ts:14`;
registered once at startup, re-registered on Settings save
(`src/main/state.ts:69-72`, `src/main/ipc.ts:22-25`). Rebinding captures the
first `keydown` (physical `Key*`/`Digit*` for layout independence;
`src/renderer/settings/index.ts:12-31`). `settings:save` returns
`hotkeyOk` and the Settings status warns when the hotkey is already
taken (Q70). A second
hotkey press while the overlay is open is ignored
(`src/main/windows.ts:78`).

---

## 4. Capture

### Q4 — Multi-monitor capture (revised twice)
**Original:** only the monitor under the cursor. **Revised (`31bc2f3`):**
overlay spans all displays; rectangles may cross monitors; capture stitches
per-display patches; the editor opens on the display containing the
rectangle centre. **Revised again by code (`34cbdf0`):** there is **one
overlay window per display** (frameless, `alwaysOnTop: 'screen-saver'`,
non-resizable/movable), not one spanning window — mixed sizes/DPI made a
single window unreliable. Mouse events are broadcast between windows in
virtual-screen coordinates; each window paints its local slice
(`src/main/windows.ts:79-109`, `src/main/ipc.ts:56-58`,
`src/renderer/overlay/index.ts:112-165`). Stitching still applies on accept:
per-display intersections are cropped from the snapshots and stitched on a
hidden canvas at the max `scaleFactor` of the intersecting displays
(`src/main/capture.ts:97-145`).

### Q62 — Overlay covers full display bounds, not work area
**Decision (2026-12-25, user report):** each overlay window must cover
the display's full `bounds`, taskbar strip included. Windows clamps a
window sized only in the `BrowserWindow` constructor to the work area
(48px short on this machine), squashing the full-bounds snapshot into
a shorter viewport — a drag that looked right on the highlight then
cropped short at the bottom in the editor. So `showOverlay` calls
`win.setBounds(display.bounds)` after construction and again after
load (a second `setBounds` sticks; constructor-only does not), and
the overlay additionally rescales the accepted rect from viewport
(CSS) px to display (DIP) px via `scaleRectToDisplay` using the
`bounds` sent in `overlay:init`, so a future clamp still crops under
the highlight. **Evidence:** `src/main/windows.ts:99-107,115-117`,
`src/renderer/overlay/index.ts:175-183`, `src/shared/geometry.ts`
(`scaleRectToDisplay`), `tests/e2e/scenarios/multi-monitor.mjs`
(inner size must equal `__displaySize`).

### Q29 — Frozen snapshot + real cursor (Code-only)
**Decision (by commit):** at the hotkey, freeze the displays first, then let
the user drag on a static snapshot. The cursor is recorded at hotkey time
with its real Win32 bitmap (`GetCursorInfo`/`GetIconInfo`/`GetDIBits` via a
persistent PowerShell daemon warmed at startup; one-shot fallback, 10s
timeout, `src/main/cursor.ts:22-28,143-243`), composited on demand. Overlay
windows are created hidden and shown only after capture completes, so they
are not photographed (`src/main/windows.ts:77-109`). Monochrome cursors
(I-beam) are composited with `mix-blend-mode: difference` so they read
black on white (`ff1d26a`, `aca035e`). The cursor arrow is drawn at true OS
size — a 12×19 glyph in a 32px bitmap (`c2605dd`). A `➤` toggle in the
overlay shows/hides the cursor in the final screenshot and persists
`captureWithCursor` (default on) immediately (`src/renderer/overlay/index.ts:167-171`).
Accept falls back to a live capture if a display snapshot is missing
(`src/main/capture.ts:101-115`).

### Q5 — Re-drag (rectangle icon)
**Decision (verbatim):** "clicking rectangle icon resumes the drag mode,
edges snap to cursor and follow it until mouse is released again. rectangle
reacts to SINGLE click". Single click on `▭` resumes drag mode; no
press-and-drag on the icon. **Follow-up decision:** bottom-right follows the
cursor, top-left stays fixed. **Contradiction in code:** the resume anchor
is the *current normalized top-left*, and `mousemove` re-normalizes from it
(`src/renderer/overlay/index.ts:96,123-131`), so dragging up/left moves the
top-left too. The control block hides while re-dragging (`5de51d0`).
Minimum rectangle is **2×2px** (Code-only; `src/renderer/overlay/index.ts:173-177`).

### Capture → file
**Decision (by commit, Q36):** accepting saves atomically as
`<target>/screenshots/YYYYMMDD/YYYYMMDD_hhmmss_mmm-<6hex>.png` — local time,
24-hour, unique suffix re-rolled on collision (`src/main/capture.ts:146-154`,
`src/shared/naming.ts:19-22`). `✕` or `Esc` cancels and clears snapshots
(`src/renderer/overlay/index.ts:184-187`).

### Q79 — Fresh capture opens fullscreen, fitted (Decided 2026-12-28)
**Decision:** accepting a capture opens the editor **fullscreen on the
display containing the rectangle centre**, with the screenshot fitted as
large as possible (never above 100%, never below 25%) and fully visible,
centred in the viewport. Only fresh captures (`overlay:capture` →
`openEditor(..., freshCapture=true)`) do this; tray/browser opens keep
the 1100×800 window. The fit is against the screenshot's live bounds,
not the 1.5× stage (`fitScreenshot` in `src/renderer/editor/viewport.ts`,
applied after `editor:init` once the flow strip has settled).
**Evidence:** `tests/e2e/scenarios/fullscreen-fit.mjs` (CDP
`Browser.getWindowForTarget` windowState + base rect inside the wrap).

### Q80 — Reinstall reuses the existing screens folder (Decided 2026-12-28)
**Decision:** the installer screens-folder page is prefilled with the
`targetFolder` from an existing install's `settings.json` — first
`%APPDATA%\TinyShot\settings.json`, then `%ProgramData%\TinyShot\settings.json`
(`LoadExistingScreensFolder` / `ReadTargetFolderFrom` in
`build/installer.nsh`, parsing the pretty-printed JSON with `StrFunc`
`${StrStr}` and un-doubling the JSON `\\`). The user can still change it;
accepting re-seeds both locations as before (Q72). Silent installs reuse
the same existing folder before falling back to
`%USERPROFILE%\Pictures\Screenshots`. A fresh machine (no existing
`settings.json`) still defaults to `Pictures\Screenshots`.

### Settings & tray (Code-only details)
Settings persist to `userData/settings.json` with per-field validation and
fallbacks (`src/shared/settings.ts:21-32`). Defaults: hotkey
`ctrl+printscreen`, target `~/Pictures/Screenshots`, flow thumb 120,
cursor on. The Settings UI has hotkey, folder, flow slider, a cursor
toggle (Q71), and Save — **no start-on-login** (none exists).
The tray menu is: Open Editor, Browse Screenshots, Open Screenshots Folder,
Open Managed Folder, Settings, Quit (`src/main/windows.ts:7-52`). “Open
Managed Folder” opens the `targetFolder` root itself (the managed folder:
`screenshots/`, `canvases/`, `uploads/`, `scrap/`, `temp/`), created if
missing, via `shell.openPath` — distinct from “Open Screenshots Folder”,
which opens only the `screenshots/` subfolder. (Q67)

---

## 5. The editor and the canvas

### Q17 — Canvas accommodates all elements (revised repeatedly)
**Decision (verbatim):** "canvas always tries to accomodate all elemetnts
on it, if there's just one screenshot - it will resize with the screenshot".
**Current model (by commit):** the stage is rooted to an **invisible 1×1
anchor** on its own layer (`listening:false`,
`src/renderer/editor/context.ts:130-134`). The screenshot opens as an
ordinary draggable element, centred on the anchor. Dragging/resizing any
element grows the stage **symmetrically** around the anchor — stage grows
by twice the overflow, every node (anchor included) shifts by the overflow,
the anchor stays at the centre, nothing is pinned or clipped; growth keeps
a 20px pad and is live (`dragmove`/`transformmove`, `5971c09`, `d65b152`).
The stage **never shrinks**; `Ctrl+C` and save export only the bounding box
of the live elements, anchor excluded. **Superseded numbers:** the Q-log
said "at least 3×"; code (`c46a7a4`, `src/shared/geometry.ts:38-52`) opens
at **1.5× the screenshot, clamped to [1500, 6000] per dimension** (Q30).
Draw tools may start outside the canvas; the canvas grows to fit
(`e321c22`). The 6000px square is a hard cap — no element border may cross
it (`7deb595`, `src/shared/geometry.ts:38-41,64-76`); the editable area is
shown with a checkerboard.

### Q31 — View memory (Code-only)
**Decision (by commit):** each file remembers its pan/zoom as left
(scale, position, wrap scroll) and is restored on switching back in the
flow; a first open centres in the viewport (`c46a7a4`,
`src/renderer/editor/context.ts:23-24`). **In-memory only** — nothing
persists across relaunch. Stage size is serialized with the scene so
repeated flow switches do not drift (`d6c5502`).

### Q16 — Every item is draggable, resizable, deletable
**Decision (verbatim):** "every item on the canvas needs to be draggable,
resizable and deletable". Applies to the base screenshot, shapes, arrows,
text, blur, erase, and pasted screenshots. All are selectable Konva nodes
with a corner-only Transformer (`rotateEnabled:false`, no rotation);
`Delete`/`Backspace` removes the selection (`src/renderer/editor/context.ts:135-139`,
`src/renderer/editor/index.ts:64-70`). Blur and erase are
**non-destructive region objects**: blur is a Gaussian patch of the base,
re-patched on `dragend`/`transformend`; erase regions are cleared only at
export (`src/renderer/editor/scene.ts:20-42`,
`src/renderer/editor/viewport.ts:301-313`). Pasted screenshots and the base
keep aspect on corner resize (`keepRatio`); shapes, arrows, and text resize
freely (`src/renderer/editor/tools.ts:19,184`). Clicking empty canvas
deselects, so `Ctrl+C` then copies the whole canvas (`eb149c5`).

### Q7 — Draw shapes set
**Decision (verbatim):** "shapes and arrows need to be separate dropdowns.
for now rect and ellipse, simple arrow in its own dropdown". No
line/freehand/highlighter in v1. **Current state:** tools are exactly
`select | rect | ellipse | arrow | blur | text | erase`
(`src/renderer/editor/types.ts:3`). Shapes is a split button (main action =
last shape, chevron = rect/ellipse menu); arrow, blur, text, and erase are
separate buttons — Arrows is a button, not a dropdown. Keys use physical
`e.code`: `V/R/O/A/B/T/E` (`src/renderer/editor/tools.ts:291-297`). Arrows
preview live and draw tools suppress node dragging (`e867b7d`); an arrow
needs drag length ≥ 3 (others need width **and** height ≥ 3), head 12×12
(`652ebba`, `src/renderer/editor/tools.ts:41,171-173`). Arrow bounds are
computed from the true head polygon, not `Konva.getClientRect()`, so
vertical/steep arrows are not cut by crops (`652ebba`,
`src/shared/geometry.ts:78-110`). Defaults: colour `#ff0000`, stroke 1–20px
(default 4) — Code-only (`src/renderer/editor/index.html:52-59`).

### Q8 — Erase
**Decision:** drag a rectangle → that area becomes PNG alpha (transparent).
No brush in v1.

### Q9 — Blur (revised)
**Decision:** Gaussian blur, radius **8px** (`filter: blur`), applied as a
copy of the base image — originally pixelate/mosaic (`2e2bb8a`,
`src/renderer/editor/scene.ts:20,75`).

### Q33 — Text growth & sticky tools (Code-only)
**Decision (by commit):** drag an area to place text; font size = dragged
height (min 8px, `src/shared/geometry.ts:33-36`); blinking caret. The box
is right-anchored: width follows the longest line (`measureText`), never
wraps, never shrinks below the drag; height follows `scrollHeight`. Plain
`Enter` commits; **only `Shift+Enter` adds a line** (`77efde5`, `5553e02`,
`src/renderer/editor/tools.ts:54-103`). Draw tools are **sticky until
`Esc`**: after finishing a stroke, or committing text, the tool is
re-applied so the next drag draws again; `Esc` cancels a mid-draw preview
(keeping the tool) or otherwise resets to `select`
(`ab036bd`, `src/renderer/editor/tools.ts:111-124,186-190,298-312`).

### Q32 — Undo/redo, zoom, pan (Code-only)
**Decision (by commit):** undo/redo covers every canvas action
(snapshot-based `UndoStack`, cap **100**; `Ctrl+Z` / `Ctrl+Shift+Z` /
`Ctrl+Y`, `739a7d0`, `src/renderer/shared/undoStack.ts:12-16`). `Ctrl`+wheel
zooms **25–400%** in 1.1 steps around the cursor, keeping
`stage.position` 0 and compensating via wrap scroll (`ba52873`, `2eb287c`,
`src/renderer/editor/viewport.ts:338-356`). **Shift-drag pans** the canvas
grab-style (capture phase, `2b2b2a0`). Fit (`Ctrl+0`) and 100% (`Ctrl+1`)
buttons exist (`ce00e61`). Fit uses `min(availW/width, availH/height)`,
clamped 25–100%, so the whole stage fits (`src/renderer/editor/viewport.ts:247`, Q68).

### Q34 — Group drag & multi-select (Code-only)
**Decision (by commit):** new items are auto-selected; `Ctrl`-drag on empty
canvas rubber-band multi-selects; group drag uses the Transformer's
built-in multi-node proxy (no manual sync; `66f500e`, `037b47a`). `Ctrl+A`
selects all live nodes and clears the flow selection (`8e3489e`). `Ctrl`/
`Cmd`-click toggles selection; `Delete` removes the selection.

---

## 6. Flow, clipboard & paste

### Q11 — Flow "put up" = replace current canvas
**Decision:** clicking a flow item swaps the single editor canvas to that
screenshot; the previous canvas is saved in state and returns when its
flow item is clicked again. One editor window. **Current state:** plain
click selects **and** opens (replacing the current canvas); `Ctrl`/`Shift`-
click only selects (range via anchor); `Enter` opens, `Ctrl+C` copies,
`Delete`/`Backspace` scraps (`src/renderer/editor/persistence.ts:260-275,344-347`,
`src/renderer/editor/index.ts:59-63`). Flow thumbnails open on **click, not
dblclick** (`a1a3852` — recorded in `docs/writing_tests.md:115-127`).

### Q12 / Q13 — What `Ctrl+C` copies; paste placement
**Decision:** `Ctrl+C` copies the **current edited canvas** — flattened PNG
exactly as it looks now, annotations and pasted elements included, cropped
to the live bounds. Paste drops at **native size, aspect kept, top-left at
the current cursor** (off-canvas cursor: centred). **Current state:**
editor `Ctrl+C` also writes a TinyShot iTXt chunk (draw instructions +
UUID) and a custom `application/x-tinyshot-scene` clipboard format
(`23d70ba`, `src/renderer/editor/clipboard.ts:35-52`,
`src/main/ipc.ts:196-209`). `Ctrl+Shift+V` forces a pixel-only paste.
**Flow `Ctrl+C` refinement (Q35):** copies the **edited canvas** (flushing
the live canvas first), not the original; the pristine screenshot has its
own "Copy original" menu entry (`8e3489e`).

### Q14 — Flow contents (refined)
**Decision (verbatim):** "recent 100 scrollable. size of the elements in
the flow is settable with a slider below it (it scales as needed) and
enlarges the flow relative to canvas vertically". **Current state:** the
flow lists the recent **100**, ordered by **freshness** = max mtime of
original, `_canvas.png`, and scene JSON, descending
(`src/main/capture.ts:161-200`). The slider below the flow (40–400px, step
10, default 120) sets thumbnail **height**; width follows true aspect
(`f6427e1`); enlarging the flow shrinks the canvas area. The editor
slider previews on `input` and persists on `change` via
`settings:save` (Q69), like the Settings slider on Save. The open file's tile mirrors the live
`Ctrl+C` crop, refreshed on every canvas action (120ms debounce)
(`f6427e1`, `src/renderer/editor/persistence.ts:43-83`).

### Q63 — Scrollwheel over the flow scrolls the flow (Decided 2026-12-25)
**Decision:** the scrollwheel over the flow strip scrolls the flow
horizontally. The flow is a single horizontal row (`overflow-x: auto`,
`src/renderer/editor/index.css:70`), so a vertical wheel has no vertical
overflow to consume and natively does nothing. A `wheel` listener on
`#flow` (`src/renderer/editor/persistence.ts`) maps `deltaY` (plus any
`deltaX`, so trackpad diagonals keep working) onto `scrollLeft`,
normalising `deltaMode` 1 (lines → 16px) and 2 (pages → `clientWidth`),
and `preventDefault()`s so the browser does not also try to scroll
vertically. Wheel over the canvas is unchanged (`Ctrl`+wheel zooms, Q32).

### Q64 — Context menus are native OS menus (Decided 2026-12-25)
**Decision:** flow and browser right-click menus are native Windows
menus, popped by main via Electron `Menu.popup({ window, x, y })` at
the raw click (`src/main/contextMenus.ts`, IPC `editor:flowMenu` /
`browser:menu`). Windows draws them above the window, so they are
never cut off by it and never flip or clamp — no DOM menu, no
positioning maths. The renderer sends the click, targets, and
`hasStash` (flow) / `deletePermanently` (browser); the chosen action
comes back over `editor:flowMenuAction` / `browser:menuAction` and
runs in the renderer, where the flow/browser state lives. Labels are
unchanged (Q46/Q47).

### Q65 — Canvas element right-click context menu (Decided 2026-12-25)
**Decision:** right-clicking a canvas element pops a native OS menu
(`Menu.popup`, Q64) at the raw click, via IPC `editor:canvasMenu` /
`editor:canvasMenuAction` (`src/main/contextMenus.ts:showCanvasContextMenu`,
`src/renderer/editor/canvasMenu.ts`). Right-click selects the element
(keeping an existing multi-selection); the menu is
Cut, Copy, Paste, Duplicate, Delete, Bring to Front, Send to Back,
Undo, Redo. Right-clicking empty canvas clears the selection and pops
Paste, Select All, Undo, Redo, Fit to Window, Actual Size instead.
**Copy** delegates to the same `copySelection()` as `Ctrl+C` (Q12/Q39):
it stores only a reference payload — `base` demoted to `paste` with
`ref: refOf(currentFile)` — plus the actions applied to it, never
pixels, so paste rebuilds by reference. Cut is Copy then Delete;
Duplicate re-serializes the selection with the same `base`→`paste`
demotion, offset by (+20, +20). Bring to Front / Send to Back reorder
the selection within the layer (preserving its relative order; the
Transformer always stays topmost). Paste anchors at the right-click
stage position. `Ctrl+X` (Cut) and `Ctrl+D` (Duplicate) hotkeys were
added alongside.

### Q66 — Selection opacity slider (Decided 2026-12-25)
**Decision:** when one or more canvas elements are selected, a small
opacity slider appears below the total selection — the union bounds of
all selected nodes — 12px below its bottom edge, with the slider's
right edge aligned with the selection's right edge (no flip or clamp:
a narrow selection at the left edge or one at the bottom still keeps
the alignment). It is a DOM overlay in the stage holder, repositioned
every animation frame so it follows drags, resizes, zoom and stage
growth. Hidden when nothing is selected. The slider is about 1/3
smaller than the original right-side version (60px range, 11px text).
The slider is 0–100%, step 1; it shows the first
selected node's opacity (mixed selections display the first node's
value) and moving it sets **every** selected node to the same absolute
opacity, live. A slider drag is one undo step (snapshot on first
`input`) and autosaves on `change`. Opacity is per node (Konva
`opacity()`, 0–1), serialized as `opacity` in the scene (omitted when
1) and clamped to 0–1 on load, so it round-trips through save,
undo/redo, copy/paste and duplicate like any other node field.
**Evidence:** `src/renderer/editor/opacity.ts`
(`opacityControlPosition`), `scene.ts` serialize/rebuild,
`canvasFormat.ts` sanitize, `tests/e2e/scenarios/opacity.mjs`.

### Q68–Q70 — Quick wins (Decided 2026-12-25)
**Q68 — Fit zoom.** `fitZoom` uses `min(availW/width, availH/height)`,
clamped to 25–100%, so the whole stage fits the visible wrap instead of
the larger dimension overflowing. **Q69 — Flow slider persistence.**
The editor flow slider previews on `input` and saves on `change` via
`settings:save` (once per release, not per tick), so the size survives
relaunch. **Q70 — Hotkey-taken warning.** `registerHotkey` returns
whether registration succeeded; `settings:save` returns
`{ settings, hotkeyOk }` and the Settings status shows “Saved, but
hotkey … is already taken.” when it did not.
**Evidence:** `viewport.ts:247`, `editor/index.ts` flow `change`
listener, `main/state.ts:69-74` / `main/ipc.ts:23-26`,
`tests/e2e/scenarios/quick-wins.mjs`.

### Q71 — Cursor toggle in Settings (Decided 2026-12-25)
**Decision:** the Settings window has a “Show cursor in captures”
checkbox bound to `captureWithCursor` (default on), saved with the
other fields. It sets the default for the overlay, whose cursor button
remains a per-capture override (and still persists via
`overlay:cursorPref`). **Evidence:** `src/renderer/settings/index.html`
(`#cursor`), `src/renderer/settings/index.ts` load/Save.

### Q25 — External pastes become uploads
**Decision:** a paste with no usable TinyShot meta (external app, breaking
Major, or `Ctrl+Shift+V`) is converted in main via `editor:saveUpload`:
pixels are written to `uploads/YYYYMMDD/upload_YYYYMMDD_hhmmss[_unique].png`
(unique ms+random suffix, atomic) with a `TinyShot` iTXt chunk carrying a
single self-referencing `{format:2, items:[paste{ref: itself}]}`, and the
editor rebuilds a `paste` node by ref (no base64 blob in the scene).
`refCandidates`/`resolveRef` search `uploads/` and `scrap/uploads/` after
`screenshots/`. Inline `src` paste remains only if the upload write fails
(`be913dc`, `src/main/ipc.ts:94-112`).

---

## 7. Persistence & formats

### Q39 — Original + actions model

**Decision (by commit):** an edited canvas is **not a picture**. It is
the pristine original, identified only by a reference, plus a list of
actions applied to it:

```
canvas = { ref: { stem, dateFolder } } + items[]
```

- The original PNG is **never altered** (`f05cb4a`). The scene
  (`<stem>_canvas.json`) carries one `base` item with only a `ref`
  (stem + date folder, never a path, never pixels) plus shape / arrow /
  text / blur / erase items (`src/renderer/editor/types.ts:6-15`,
  `src/renderer/editor/scene.ts:47-67,82-95`). On save, a ref-less base
  is re-read from the pristine original
  (`src/renderer/editor/persistence.ts:98-99`).
- `<stem>_canvas.png` is a **derived export only** — a flattened
  rendering of the live bounds for external apps, thumbnails, and
  Save As. It is never the source of truth; the scene is.
- **Copy = ref + items, never pixels.** Editor `Ctrl+C` demotes `base`
  → `paste` with `ref: refOf(currentFile)`, `src: undefined`
  (`src/renderer/editor/clipboard.ts:41-44`); flow Copy reads the scene
  and does the same demotion (`src/main/ipc.ts:317-323`); browser
  `Ctrl+C` copies pure `paste` refs (`src/main/ipc.ts:257-260`).
  Paste rebuilds nodes by resolving the ref (`scene.ts:82-95`).

**Known exceptions (leaks — pixels escape the model):**

1. **No-scene fallback.** Flow Copy embeds the flattened `_canvas.png`
   as base64 `src` when no scene exists (`src/main/ipc.ts:326-330`);
   opening with no scene makes it the `base` itself, annotations baked
   in (`src/renderer/editor/persistence.ts:200`).
2. **Blur serializes its pixel patch** (`src`), not just region +
   radius (`src/renderer/editor/scene.ts:67,75,110`).
3. **External paste** falls back to inline `src` pixels if the
   `uploads/` write fails (`src/renderer/editor/clipboard.ts:72-91`).
4. **`Ctrl+C` also writes flattened pixels** for external apps — by
   design, but Q12's wording ("flattened PNG exactly as it looks now")
   hides the ref payload.

No code changes needed unless the leaks are closed. Dealing with
`_canvas.png` (strictly needed nowhere; currently load-bearing in
open fallback, flow tiles, and flow Copy) is deferred.

### Q28 — Save model (Code-only; supersedes Q6)
**Decision (by commit):** the original PNG is **never altered**. Edits
auto-save (500ms debounce, `scheduleAutoSave`) and `Ctrl+S` write
`<stem>_canvas.png` (flattened) and `<stem>_canvas.json` (scene) under
`canvases/YYYYMMDD/` beside the original's date folder, each atomically,
through a queued save (`f05cb4a`, `ce00e61`, `7f4d8ab`,
`src/renderer/editor/persistence.ts:85-104`). Closing the editor flushes
the pending save (main waits up to 3s for `editor:flushed`) and returns to
the tray. **Save As…** (`Ctrl+Shift+S`) writes the flattened PNG only, to a
chosen file — no scene (`5209662`). On open, priority is: in-memory state
→ scene JSON → breaking-Major preserve → flattened `_canvas.png` as a
single `src` base → pristine original. **Revert to original** stashes the
scene in `temp/<stem>_canvas.json` and deletes the canvas; **Restore**
reads the stash. Stashes are wiped on app start.

### Q24 — Canvas format versioning (semver)
**Decision:** every durable canvas (`<stem>_canvas.json`), stash, and
clipboard payload carries `{format: 2, appVersion, savedAt, stage, items}`.
Compatibility is by **Major only**: Minor/Patch drift in either direction
(and legacy unversioned `{v:1}` / bare-array files) loads as a best-effort
approximation — unknown kinds/fields dropped, missing/invalid fields
defaulted. A different Major is truly breaking: the scene JSON and
flattened PNG are preserved as `<stem>_canvas.<writtenVersion>.json/.png`,
a red banner names both versions, and the pristine original opens as a
fresh canvas instance (`ddb9d23`, `src/shared/canvasFormat.ts:20-29`).

### Q36 — Durability (Code-only)
**Decision (by commit):** unique captures (ms+hex suffix), atomic queued
saves, close-flush, and an open generation token so a stale async open
cannot overwrite a newer one (`7f4d8ab`). Delete moves screenshot +
`_canvas.png` + `_canvas.json` to `scrap/screenshots|canvases/…` (dedup
`-N` suffixes) and removes the `temp/` stash (`b3316f5`,
`src/main/ipc.ts:164-181`).

### Naming & layout (Code-only, except Q24/Q25)
```
<target>/                       default: ~/Pictures/Screenshots
  screenshots/YYYYMMDD/YYYYMMDD_hhmmss[_mmm-hex].png   pristine originals
  canvases/YYYYMMDD/<stem>_canvas.{png,json}           edited canvases
  uploads/YYYYMMDD/upload_YYYYMMDD_hhmmss[_unique].png external pastes (Q25)
  scrap/screenshots|canvases/YYYYMMDD/…                deleted (dedup -N)
  temp/<stem>_canvas.json                              revert stashes, wiped at start
```
Legacy flat screenshots (no `screenshots/` segment) resolve with the
containing directory as the target (`src/shared/naming.ts:68-89`);
`1ba781e` makes them resolve from the browser and stay in the flow after
relaunch.

---

## 8. The screenshot browser

### Q26 — Screenshot browser window (refined)
**Decision:** a separate `TinyShot Browser` window (tray + editor
`Browse…`, singleton). Left: scrollable folder tree (PNG-bearing dirs
only, `canvases`/`temp` pruned, recursive PNG counts, top-level expanded).
Right: scrollable grid of PNGs only (JSON never shown), newest first,
thumbnails resized in main via `nativeImage` in windowed batches
(viewport + overscan only, one batch per scroll) through a concurrency-3
queue sorted by distance to the viewport centre, so visible thumbnails
decode first. Thumbnail width adjustable 40–600px (localStorage).
**Double-click** opens the canvas; `Ctrl+C` (click / Ctrl+click /
Shift+click selection) writes pixels of the first selection plus a
draw-instruction payload of all selections as `paste` refs, so `Ctrl+V`
in any canvas rebuilds them by reference (`f454f84`, `9cb5499`,
`src/main/browser.ts`, `src/renderer/browser/index.ts`).

### Q27 — Browser arrivals join the flow only when edited
**Decision:** only browser arrivals promote, and only on first *edit*
(`scheduleAutoSave`, before the 500ms debounce), via a `viaBrowser` flag
threaded `browser:open` → `editor:init` → `openFile`; flow/capture/tray
opens clear it. Merely opening a browser file never reorders the flow
(`6cd42b6`, `122f074`).

### Q37 — Browser delete & zoom (Code-only)
**Decision (by commit):** `Delete`/`Backspace` scraps live files; deleting
an already-scrapped file (trash-can badge) deletes it **permanently**
(confirm unless `Shift`) (`edebdc0`). `Ctrl`+wheel zooms thumbnails
(`2ce3d10`). The tree keeps its expansion across scrap reloads
(`65cd839`). The synthetic root is "Everything (incl. scrap)"; `scrap/`
is a normal tree node.

---

## 9. Quality & process

### Q18 — Modern, safe, tested at birth
**Decision (verbatim):** "written code must adhere to modern standards and
be safe. features must be tested at birth and regressions need to be
avoided". Implications: TypeScript strict, current Electron/Node APIs,
IPC validated at the boundary, paths sanitized, no shell injection,
context isolation + `nodeIntegration: false`; every feature lands with
tests (unit for pure logic, e2e for capture/overlay/editor flows); a fix
lands with a failing-then-passing regression test. *Gap:* no ESLint /
Prettier config, no CI gate exists in the repo.

### Q19 — Performance, unless complexity explodes
**Decision (verbatim):** "when it doesn't lead to explosive complexity
growth optimality of perfomance needs to be achieved". Prefer the
performant approach when it costs little (parallel display capture,
windowed thumbnail batches, live-crop flow thumbs); accept the simpler
approach when optimizing would blow up complexity.

### Q20 — npm supply-chain safety
**Decision (verbatim):** "google for recent npm security vulnerabilities
before installing things. record it. my safety is paramount". Recorded in
`docs/npm-security.md` (checked 2026-12-23): exact pins + committed
lockfile, `ignore-scripts=true` with a committed allowlist, ≥ 3-day
version cooldown, `npm ci` + `npm audit` gate before any dependency
commit. *Drift:* `package.json` now pins `electron 45.8.2` (the security
doc still cites 35.7.5) and `allowScripts` still lists the stale
`electron@35.7.5` — re-check before the next dependency change.

### Q21 — Code cleanliness
**Decision (verbatim):** "code cleanliness must be a concern when
writing". One concern per module (editor: scene / tools / viewport /
persistence / clipboard; main: state / windows / capture / ipc); a file
past ~250 lines is a smell. `src/shared` is the single source of truth;
renderer copies are generated by `scripts/copy-shared.mjs`, never
hand-edited. Cross-module calls go through a shared context/hooks object;
mutable state lives in one `state`/`AppState` object.

### Q22 / Q23 / Q38 — Collaboration
**Decision:** push only on explicit user request (`a458fcd`); all work on
feature branches, never directly on `master`, and ask before merging
(`994087b`). **Decision (`42df014`):** any work that changes, introduces,
or removes a direction or feature updates this document in the same
commit.

### Testing rules (process, not product)
`AGENTS.md` + `docs/writing_tests.md` + `docs/gotchas.md`: do not run the
full e2e suite per change; unit + build + targeted CDP checks only; new
scenarios in `tests/e2e/scenarios/` on the shared harness; record every
framework-assumption failure. Editor hotkeys use `e.code` (physical key)
so the Russian layout works.

---

## 10. Still assumed (not yet decided)

- Start-on-login — no setting, no tray item, no `setLoginItemSettings`.
- Whether `hhmmss` 24-hour / `~/Pictures/Screenshots` default should be
  confirmed by the user (code already embodies both).

## 11. What is *not* decided (do not invent)

No line/freehand/highlighter tools, no rotation,
no brush erase, no installer/auto-update, no macOS, no Linux behaviour,
no text font family/size beyond "font = dragged height", no minimum
rectangle beyond the code's 2×2px, no multi-editor windows.

---

## 12. A–C: undocumented sweep (2026-12-25)

Recorded from a commit-by-commit audit against Q1–Q38. All **Code-only**
unless marked otherwise; none was ever explicitly decided.

### A. Behaviour decisions

- **Q40 — Single-instance lock.** A second launch quits immediately
  (`src/main/index.ts:16-19`).
- **Q41 — Startup fold.** Stray `<parent-of-target>/canvases/*_canvas.*`
  (legacy flat-file mapping) are folded into `<target>/canvases` on start
  (`src/main/index.ts:26-41`).
- **Q42 — Tray “Open Editor” fallback.** Opens the current editor file,
  else the most-recent screenshot (`src/main/windows.ts:23-27`).
- **Q43 — Overlay focus.** The overlay window nearest the *current* cursor
  is focused (`src/main/windows.ts:109`).
- **Q44 — Control block position.** Anchored at the release point,
  clamped to the window minus 170×48 (`src/renderer/overlay/index.ts:102-105`).
- **Q45 — Cursor fallbacks.** No Win32 bitmap → 32×32 arrow + polygon
  fallback; `cursorType` is sent but never read
  (`src/main/cursor.ts:222-239`, `windows.ts:124`).
- **Q46 — Flow context menu.** Open / Copy (canvas) / Copy original /
  Restore canvas / Revert to original / Delete…
  (`src/renderer/editor/persistence.ts:305-331`).
- **Q47 — Browser context menu.** Open / Copy / Copy path / Reveal /
  Delete (`src/renderer/browser/index.ts:254-257`).
- **Q48 — Browser sort.** Grid newest-first by **basename descending**,
  not mtime; tree alphabetical (`src/main/browser.ts:31,63`).
- **Q49 — Browser thumbs.** 16:10 `object-fit: cover` crop; main cache
  cleared at >500 entries; batch 24–200 (viewport + overscan)
  (`src/renderer/browser/index.css:48-56`, `src/main/ipc.ts:240-253`,
  `src/renderer/browser/index.ts:114-119`).
- **Q50 — Flow 16:9 tiles (superseded).** Uniform 16:9 tiles (`d623be1`);
  reversed by `f6427e1` (true aspect, Q35) — neither was recorded.
- **Q51 — “Shift canvas once per drag” (obsolete).** Pre-anchor model
  (`cbae979`); superseded by the anchor growth model (Q17).

### B. UI / polish

- **Q52 — Hidden scrollbars.** Canvas and filmstrip scrollbars hidden
  (`4af9670`).
- **Q53 — Filename in window title.** `TinyShot Editor — <file>`; the
  toolbar no longer scrolls (`a0c1cd2`).
- **Q54 — Button micro-animations.** Hover lift, press shrink, entrance
  pop (`5225cb3`).
- **Q55 — Browser chrome.** Green app header, grey sidebar, bordered
  card grid, cell hover lift (`6b02d5e`).
- **Q56 — Editor toolbar.** Icon groups, split-dropdown Shapes,
  shortcuts, Save button (`3da219d`).
- **Q57 — Window sizes.** Browser 1100×760, settings 480×440
  (`src/main/windows.ts:45-75`); all windows hide Electron's default
  menu bar (`autoHideMenuBar`).
  (`src/main/windows.ts:45-75`); editor 1100×800 is in §4.

### C. Limits / numbers

- **Q58 — Caps.** iTXt payload 10 MB; scene items 10,000; coordinate
  bound 100,000 (`src/main/pngChunk.ts:4`, `src/renderer/editor/clipboard.ts:10`,
  `src/shared/canvasFormat.ts:48`).
- **Q59 — Debounces / timeouts.** Flow-thumb debounce 120 ms; browser
  thumb re-render debounce 120 ms; close-flush timeout 3 s
  (`src/renderer/editor/persistence.ts:55`, `src/renderer/browser/index.ts:296`,
  `src/main/windows.ts:166`).
- **Q60 — Initial placeholder stage.** 800×600 before first open
  (`src/renderer/editor/context.ts:124`).
- **Q61 — Fit zoom `max` of ratios.** Known defect, fixed by Q68:
  `viewport.ts:247` (see Q32).
