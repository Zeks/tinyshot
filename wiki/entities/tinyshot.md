---
title: TinyShot
created: 2026-12-25
updated: 2026-12-25
type: entity
tags: [project, tool, engineering]
sources: [raw/git/2026-12-25-tinyshot-code.md]
confidence: high
contested: false
contradictions: []
---

# TinyShot

## Summary

TinyShot is a personal screenshotter for Windows 11: a tray app with a global hotkey (`Ctrl+PrintScreen` by default), region capture across all displays, and a Konva canvas editor. Version 0.1.0, distributed as a portable exe only. The design document (`docs/design_document.md`) records 61 decisions (Q1-Q61); any direction or feature change must update it in the same commit.

## Key facts

- Stack: Electron 45 + Konva 9.3.22 (not Fabric); TypeScript 5.9; main/preload CommonJS, renderer ES modules.^[raw/git/2026-12-25-tinyshot-code.md]
- Defaults (`src/shared/settings.ts`): hotkey `ctrl+printscreen`, target folder `~/Pictures/Screenshots`, flow thumbnail height 120 px (clamped 40-400), cursor shown in frozen snapshot.^[raw/git/2026-12-25-tinyshot-code.md]
- Capture: one overlay window per display, frozen snapshot with the real Win32 cursor bitmap, stitched result (Q4, Q29).^[raw/git/2026-12-25-tinyshot-code.md]
- Storage: `screenshots/`, `canvases/`, `uploads/`, `scrap/`, `temp/` under the target folder; originals are never altered.^[raw/git/2026-12-25-tinyshot-code.md]
- Testing: vitest unit tests; CDP e2e suite run only when asked (AGENTS.md).^[raw/git/2026-12-25-tinyshot-code.md]

## Relations

- Implements the [[original-plus-actions-model]]: a canvas is a reference to the pristine original plus a list of actions.
- Capture and editing are synthesized in [[tinyshot-architecture]]; the decision record is mapped in [[tinyshot-decisions-map]].

## Open questions

- Is `_canvas.png` (the derived flattened export) still needed anywhere, or can all three current consumers (open fallback, flow tiles, flow copy) render from the scene? (Deferred; Q39.)
- Start-on-login: still undecided.
