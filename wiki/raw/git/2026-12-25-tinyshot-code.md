---
title: TinyShot code snapshot
source_url: F:\tinyshot
ingested: 2026-12-25
published: Unknown
sha256: 5da2c3133ce2fca201efbb34c105606c78d25a95d7b1f1f4c0ca4a3894f1dcae
source_type: git
---

# TinyShot code snapshot

> Source: local git repository `F:\tinyshot`
> Collected: 2026-12-25
> Published: Unknown

## HEAD

- Commit: `0e381b7` — Design doc: record Q39 original+actions model (canvas = {ref} + items); _canvas.png derived only
- Previous commits: `3274c20` (record undocumented sweep A-C as Q40-Q61), `0b12790` (AGENTS.md: do not run subagents), `20dbfaa` (recreate design_document.md from decisions and commits, Q1-Q38), `42df014` (AGENTS.md: require design-document update in the same commit).
- Working tree: clean.

## What it is

`package.json`: name `tinyshot`, version `0.1.0`, description "Personal screenshotter: tray, global hotkey, region capture, canvas editor". Main entry `dist/main/index.js`. Scripts: `build` (copy-shared + tsc main + tsc renderer + copy-assets), `start`, `test` (vitest), `test:e2e` (CDP harness), `dist` (electron-builder --win portable). Sole runtime dependency: `konva` 9.3.22. Dev: Electron 45.8.2, electron-builder 26.18.0, TypeScript 5.9.3, vitest 5.1.2.

## Source tree (src/)

- `src/main/` (CommonJS): `index.ts` (single-instance lock, startup fold of stray canvases, cursor-grabber warmup), `windows.ts` (tray, per-display overlay windows, editor/browser/settings windows), `capture.ts` (frozen snapshot, stitching, cursor), `cursor.ts` (Win32 cursor bitmap via PowerShell Add-Type), `ipc.ts` (editor/browser IPC, clipboard, loadBase/hasCanvas, copyFilesToClipboard), `browser.ts` (listing/sort), `pngChunk.ts` (iTXt payload, MAX_PAYLOAD_BYTES = 10_000_000), `state.ts` (settings load, hotkey registration).
- `src/preload/index.ts`: context bridge.
- `src/renderer/overlay/`: region selection, control block, re-drag.
- `src/renderer/editor/`: Konva canvas editor — `index.ts`, `context.ts`, `scene.ts` (serialize/rebuild, ref vs src), `viewport.ts` (zoom/pan, view memory), `tools.ts`, `clipboard.ts` (Ctrl+C demotes base to paste), `persistence.ts` (autosave, open priority, flow filmstrip), `canvasFormat.ts` (scene envelope, item cap 10,000, coordinate bound 100,000), `types.ts` (Serialized, ImageRef).
- `src/renderer/browser/`: screenshot browser grid, folder tree, delete/permanent delete.
- `src/renderer/settings/`: settings window.
- `src/shared/` (copied to both main and renderer by scripts): `settings.ts` (defaults: hotkey `ctrl+printscreen`, targetFolder `~/Pictures/Screenshots`, flowThumbSize 120 clamped 40-400, captureWithCursor true), `naming.ts` (screenshots/, canvases/, uploads/, scrap/, temp/ layout; canvasPathFor/scenePathFor/refCandidates), `geometry.ts` (MAX_CANVAS_SIZE = 6000, MIN_CANVAS_SIZE = 1500, textFontSize, symmetricGrowth), `canvasFormat.ts`, `undoStack.ts`.

## Design decisions (docs/design_document.md, Q1-Q61)

61 recorded decisions, Q1-Q38 recreated from the Q-log and commits, Q39 original+actions model, Q40-Q61 undocumented sweep. Notable:

- Q1 Electron + Konva (not Fabric). Q2 Windows 11 first, no macOS. Q10 portable exe only.
- Q4 capture spans all displays, one overlay window per display, stitched.
- Q28 originals untouched; `<stem>_canvas.png` + `<stem>_canvas.json` scene; auto-save; Save As.
- Q39 canvas = `{ref: {stem, dateFolder}}` + items[]; `_canvas.png` is a derived export only; copy = ref + items. Four known pixel leaks: no-scene fallback, blur pixel patch, external-paste fallback, Ctrl+C flattened pixels.
- Q30 initial stage 1.5x clamped 1500-6000. Q32 undo/redo, zoom 25-400%, Fit/100%, Shift-drag pan. Q36 durability: unique captures, atomic queued saves, close-flush.
- Q38 process: design document updated in the same commit as any direction/feature change.
- Known contradictions: Q5 top-left fixed (contradicted), Q7 Arrows dropdown (actually a button), Q61 fit zoom uses `max` of ratios (defect).

## Process rules (AGENTS.md)

- No subagents. Read `docs/design_document.md` before starting any work; update it in the same commit for any direction/feature change.
- Use `npm.cmd`; do not run the full e2e suite unless asked.
- Renderer compiles as ES modules; main/preload as CommonJS. Editor hotkeys use `e.code` (physical key) for Russian layout.
