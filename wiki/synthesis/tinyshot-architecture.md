---
title: TinyShot architecture
created: 2026-12-25
updated: 2026-12-25
type: synthesis
tags: [engineering, project, workflow]
sources: [raw/git/2026-12-25-tinyshot-code.md]
confidence: high
contested: false
contradictions: []
---

# TinyShot architecture

## Overview

TinyShot is an Electron app split into a CommonJS main process, a preload bridge, and ES-module renderers (overlay, editor, browser, settings), with `src/shared/` copied into both main and renderer builds. Capture flows tray -> hotkey -> per-display overlay -> frozen snapshot -> editor; persistence is scene-first under the [[original-plus-actions-model]].

## Capture

- `src/main/index.ts` takes a single-instance lock, loads settings, warms the cursor-grabber daemon, and folds stray legacy `canvases/` into the target folder.
- `src/main/windows.ts` opens one overlay window per display, focused on the window nearest the current cursor; `src/main/capture.ts` freezes the desktop and stitches displays, embedding the real cursor bitmap from `src/main/cursor.ts` (PowerShell Add-Type).
- Region selection happens in `src/renderer/overlay/`; re-drag uses the rectangle icon (Q5).

## Editor

- `src/renderer/editor/` builds a Konva stage: `scene.ts` serializes/rebuilds items (ref vs `src`), `viewport.ts` handles zoom 25-400%, Fit/100%, Shift-drag pan and per-file view memory, `tools.ts` implements shapes, arrows, text, blur, and erase, `clipboard.ts` demotes `base` to `paste` on `Ctrl+C`, and `persistence.ts` auto-saves, opens scenes, and runs the flow filmstrip.
- The canvas grows symmetrically to fit all elements, clamped 1500-6000 px (initial stage 1.5x the screenshot).

## Persistence and browser

- `src/main/ipc.ts` and `src/renderer/editor/canvasFormat.ts` define the scene envelope `{format: 2, appVersion, savedAt, stage, items}` with semver versioning (Major-only breaking). Saves are atomic and queued; close flushes within 3 s.
- `src/renderer/browser/` lists screenshots by basename descending with a folder tree, 16:10 cover thumbnails, and delete/permanent-delete.

## See also

- [[tinyshot]] — the project entity.
- [[original-plus-actions-model]] — the persistence model.
- [[tinyshot-decisions-map]] — Q1-Q61 decision record.
