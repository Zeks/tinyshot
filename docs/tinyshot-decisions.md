# TinyShot — Decisions

> Recorded one question at a time. Free-text answers preserved verbatim where given.

## Q1 — Tech stack

**Status:** Decided.

**Constraint (verbatim):**
> let's narrow it down a bit: tech must support canvas extension later since I want to compose multiple screenshots from something line a flow element on the bottom of the post screenshot window keeping the recent screenshots for grabbing them and collaging

**Decision:** Electron + Konva/Fabric (Recommended)

**Implication:** The editor must grow from one screenshot on a canvas into a collage canvas with a recent-screenshots strip (flow element) at the bottom of the post-screenshot window, from which screenshots can be dragged/grabbed onto the canvas. Konva/Fabric handles drag, layers, undo, collage.

## Q2 — Platforms / order

**Decision:** Linux and Windows only. Mostly concerned about Windows 11 for now.

**Implication:** No macOS. Linux (X11 vs Wayland) deferred until Windows 11 works; do not block v1 on Wayland global hotkeys/capture.

## Q3 — Default hotkey

**Decision:** Ctrl+PrintScreen (`ctrl-ptrinscreen`)

**Note:** Settings will allow rebinding by pressing keys. Warn if Ctrl+PrintScreen is already taken by the OS/another app.

## Q4 — Multi-monitor capture

**Decision:** Overlay spans all displays (revised).

**Implication:** One overlay window covering the union of all display bounds. Capture initiated on any screen; the rectangle may cross monitors. Capture stitches per-display patches (hidden canvas) when the rectangle intersects multiple displays; editor opens on the display containing the rectangle centre.

## Q5 — Rectangle-icon re-drag meaning

**Decision (verbatim):**
> clicking rectangle icon resumes the drag mode, edges snap to cursor and follow it until mouse is released again. rectangle reacts to SINGLE click

Single click on the rectangle icon resumes drag mode (no press-and-drag on the icon itself). The rectangle then follows the cursor until the mouse is released again.

### Q5 follow-up — which edge snaps?

**Decision:** Bottom-right corner (Recommended)

Top-left stays fixed; bottom-right follows the cursor, so the rectangle enlarges (or shrinks, if dragged up/left).

## Q6 — Editor save behaviour

**Decision:** Overwrite original PNG (Recommended)

Edits replace the file already saved on tick (`screenshots/YYYYMMDD/YYYYMMDD_hhmmss.png`); closing the editor returns to tray. No Save As in v1.

## Q7 — Draw-shapes set

**Decision (verbatim):**
> shapes and arrows need to be separate dropdowns. for now rect and ellipse, simple arrow in its own dropdown

**Implication:** Two separate toolbar dropdowns: Shapes (rectangle, ellipse for now) and Arrows (simple arrow for now). No line/freehand/highlighter in v1.

## Q8 — Erase meaning

**Decision:** Drag rectangle → transparent (Recommended)

Drag a rectangle; that area becomes PNG alpha (transparent). No brush in v1.

## Q9 — Blur meaning

**Decision:** Gaussian blur (revised; originally pixelate/mosaic)

Drag a rectangle; that area becomes a Gaussian-blurred copy of the base image (radius 8px, canvas `filter: blur`).

## Q10 — Distribution

**Decision:** Portable zip / exe only

No installer, no auto-update in v1. Unzip and run; app starts in tray.

---

## Summary

| # | Decision |
|---|---|
| Q1 | Electron + Konva/Fabric (web canvas, for future collage) |
| Q2 | Linux + Windows only; Windows 11 first |
| Q3 | Default hotkey Ctrl+PrintScreen (rebindable in Settings) |
| Q4 | Overlay spans all displays; cross-monitor rectangles stitched |
| Q5 | Rectangle icon: single click resumes drag; top-left fixed, bottom-right follows cursor until release |
| Q6 | Editor overwrites original PNG; close returns to tray |
| Q7 | Separate Shapes (rect, ellipse) and Arrows (simple arrow) dropdowns |
| Q8 | Erase = drag rectangle → transparent |
| Q9 | Blur = drag rectangle → Gaussian blur |
| Q10 | Portable zip/exe only |

## Collage / Flow strip

**Spec (verbatim):**
> when the user clicks on another screenshot in the flow below the canvas it is put up, the user then can press ctrl-c, then navigate to the latest canvas (it is stored in the state it was) and press ctrl-v, at this moment the other screenshot is dropped on the canvas as a separate draggable element, the let upper corher of the new screenshot is placed where the cursor is.

**Interpretation:**
- Flow strip below the canvas shows other (recent) screenshots.
- Clicking one in the strip "puts it up" (preview / brings it forward).
- Ctrl-C copies that screenshot.
- Navigate back to the latest canvas — its state is preserved as it was.
- Ctrl-V drops the copied screenshot onto that canvas as a separate draggable element.
- The new element's top-left corner is placed at the current cursor position.

## Q11 — 'Put up' meaning / number of canvases

**Decision:** Replaces current canvas

Clicking a flow item swaps the single editor canvas to that screenshot. The previous canvas is saved in state and returns when its flow item is clicked again. One editor window.

## Q12 — What Ctrl-C copies

**Decision:** Current edited canvas (Recommended)

Flattened PNG of the canvas exactly as it looks now, annotations and pasted elements included.

## Q13 — Paste size / cursor

**Decision:** Native size, top-left at cursor (Recommended)

Full resolution, aspect kept. Top-left corner at the current cursor position. (Off-canvas cursor: place at canvas centre — assumed.)

## Q14 — Flow contents

**Decision (verbatim):**
> recent 100 scrollable. size of the elements in the flow is settable with a slider below it (it scales as needed) and enlarges the flow relative to canvas vertically

**Implication:** The flow shows the most recent 100 screenshots, scrollable. A slider below the flow sets the thumbnail/element size; larger thumbnails enlarge the flow area vertically at the expense of the canvas (canvas resizes accordingly). Order assumed newest first; slider value assumed persisted in Settings/state.

## Q15 — Pasted element tools

**Decision:** Drag + corner resize + Delete key (Recommended)

Drag to move; corner handles resize keeping aspect; Delete removes the selected element. No rotate / layer-order controls in v1.

## Q16 — Every canvas item is draggable, resizable, deletable

**Decision (verbatim):**
> every item on the canvas needs to be draggable, resizable and deletable.

**Scope:** Applies to *every* canvas item — the base screenshot, shapes (rectangle, ellipse), arrows, text, blur regions, erase regions, and pasted screenshots — not just pasted elements (Q15).

**Implications:**
- All tools produce selectable Konva nodes with a Transformer (drag + resize handles); `Delete` removes the selected item.
- Blur and erase must be **non-destructive region objects**, re-applied when rendering/exporting — not baked into the base image on creation. Deleting a blur/erase region restores the underlying pixels; resizing it re-applies the effect to the new area.
- Base screenshot: draggable (original spec) and resizable; resizing it resizes the canvas (Q17).
- Shapes/arrows/text resize freely; pasted screenshots keep aspect on corner resize (Q15).

## Q17 — Canvas auto-accommodates all elements

**Decision (verbatim):**
> canvas always tries to accomodate all elemetnts on it, if there's just one screenshot - it will resize with the screenshot

**Implication:** The canvas is rooted to an invisible anchor element at its center. The screenshot opens as an ordinary element centered in a stage at least 3x its size, so dragging it behaves exactly like dragging a rectangle. Dragging/resizing any element grows the stage symmetrically around the anchor (stage grows by twice the overflow, every node shifts by the overflow, the anchor stays at the center) — nothing is pinned or clipped. The stage never shrinks; Ctrl+C (and save) export only the bounding box of the live elements, the anchor excluded.

## Q18 — Code quality: modern, safe, tested at birth

**Decision (verbatim):**
> written code must adhere to modern standards and be safe. features must be tested at birth and regressions need to be avoided

**Implications:**
- Modern standards: TypeScript strict mode, current Electron/Node APIs, ESLint + Prettier, no `any` leaks, no deprecated APIs.
- Safe: no unhandled promises, IPC validated at the boundary (renderer input never trusted in main), paths sanitized, no shell injection, context isolation + `nodeIntegration: false`.
- Tested at birth: every feature lands with tests (unit for pure logic, integration/e2e for capture/overlay/editor flows) — a feature without a test is not done.
- Regression avoidance: tests run on every commit; a fix lands with a failing-then-passing regression test; CI gate before merge.

## Q19 — Performance optimality, unless complexity explodes

**Decision (verbatim):**
> when it doesn't lead to explosive complexity growth optimality of perfomance needs to be achieved

**Implication:** Prefer the performant approach when it costs little; accept the simpler/slower one when optimizing would blow up complexity. No premature optimization — but don't leave obvious wins (e.g. re-rendering the whole stage on each mousemove, re-scanning the screenshots folder on every flow refresh) on the table either.

## Q20 — npm supply-chain safety is paramount

**Decision (verbatim):**
> google for recent npm security vulnerabilities before installing things. record it. my safety is paramount

See `docs/npm-security.md` (checked 2026-12-23): exact pins + committed lockfile,
`ignore-scripts=true` with a committed allowlist, ≥ 3-day version cooldown,
`npm ci` + `npm audit` gate before any dependency commit.

## Q21 — Code cleanliness is a first-class concern

**Decision (verbatim):**
> code cleanliness must be a concern when writing

**Implication:**
- No god-files: one concern per module (scene / tools / viewport / persistence /
  clipboard in the editor; state / windows / capture / ipc in main). A file
  growing past ~250 lines is a smell — split it before adding features.
- No duplicated sources: `src/shared` is the single source of truth; renderer
  copies are generated by `scripts/copy-shared.mjs`, never hand-edited.
- Cross-module calls go through a shared context/hooks object, not globals or
  import cycles. Mutable state lives in one `state`/`AppState` object.
- A refactor lands with `npm test` + `npm run build` + the affected e2e
  scenarios green, and behaviour unchanged.

## Q22 — Push only on user request

**Decision:** Commit locally as work lands, but push to `origin` only when the
user explicitly asks. Never push as part of finishing a task.

## Q24 — Canvas format versioning (semver)

**Decision:** Every durable canvas (`<stem>_canvas.json`), stash, and clipboard
payload carries `{format: 2, appVersion: "Major.Minor.Patch", savedAt, items}`.
Compatibility is by **Major only**: Minor/Patch drift in either direction (and
legacy unversioned `{v:1}` / bare-array files) loads as a best-effort
approximation — unknown kinds/fields dropped, missing/invalid fields defaulted.
A different Major is truly breaking: the scene JSON and flattened PNG are
preserved as `<stem>_canvas.<writtenVersion>.json/.png`, a red banner names
both versions, and the pristine original opens as a fresh canvas instance.

## Q25 — External pastes become uploads

**Decision:** A paste with no usable TinyShot meta (external app, breaking
Major, or Ctrl+Shift+V) is converted in main via `editor:saveUpload`: the
pixels are written to `uploads/YYYYMMDD/upload_YYYYMMDD_hhmmss[_unique].png`
(unique ms+random suffix, atomic) with a `TinyShot` iTXt chunk carrying a
single self-referencing `{format:2, appVersion, items:[paste{ref: itself}]}`,
and the editor rebuilds a `paste` node by ref (no base64 blob in the scene).
`refCandidates`/`resolveRef` search `uploads/` and `scrap/uploads/` after
`screenshots/`. Inline `src` paste remains only if the upload write fails.

## Q26 — Screenshot browser window

**Decision:** A separate `TinyShot Browser` window (tray + editor `Browse…`
button, singleton). Left: scrollable folder tree (PNG-bearing dirs only,
`canvases`/`temp` pruned, recursive PNG counts, top-level expanded). Right:
scrollable grid of PNGs only (JSON never shown), newest first, thumbnails
resized in main via `nativeImage` in windowed batches (viewport + overscan
only, one batch per scroll) through a concurrency-3 queue sorted by distance
to the viewport centre, so visible thumbnails decode first.
Thumbnail width adjustable 40–600px (localStorage). Double-click opens the
canvas; Ctrl+C (click / Ctrl+click / Shift+click selection) writes pixels of
the first selection plus a draw-instruction payload of all selections as
`paste` refs, so Ctrl+V in any canvas rebuilds them by reference.

## Q27 — Browser-opened screenshots join the flow only when edited

**Decision:** Only browser arrivals promote, and only on first *edit*
(`scheduleAutoSave`, before the 500ms autosave debounce), via a
`viaBrowser` flag threaded `browser:open` → `editor:init` → `openFile`;
flow/capture/tray opens clear it. The flow (`editor:listRecent`) sorts by
freshness = max(original, `_canvas.png`, scene JSON) mtime, so the
pending autosave keeps the promoted file at the front on the next
refresh / relaunch. Merely opening a browser file never reorders.

## Q23 — Work on feature branches; ask before merging

**Decision:** All work lands on a feature branch (e.g. `feature/<name>`), never
directly on `master`. When the work is done, ask the user whether to merge it
into `master` — never merge (or push `master`) without explicit approval.

## Still assumed (not yet asked)

- `hhmmss` = 24-hour local time; default target folder = `Pictures/Screenshots` (to confirm)
- Esc cancels overlay; minimum rectangle size; text tool font/size; undo/redo; zoom/pan in editor; start-on-login
