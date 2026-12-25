---
title: TinyShot decisions map
created: 2026-12-25
updated: 2026-12-25
type: synthesis
tags: [decision, project, knowledge-management]
sources: [raw/git/2026-12-25-tinyshot-code.md]
confidence: high
contested: false
contradictions: []
---

# TinyShot decisions map

## Overview

`docs/design_document.md` is the single decision record: Q1-Q38 recreated from the Q-log and commits, Q39 the original+actions model, Q40-Q61 an undocumented sweep. This page is a map, not a copy — the document wins on any disagreement. Process rule (Q38): update the document in the same commit as any direction/feature change; no subagents (AGENTS.md).

## By area

- Platform & distribution: Q1 Electron + Konva (not Fabric), Q2 Windows 11 first, no macOS, Q10 portable exe only, Q3 default hotkey `Ctrl+PrintScreen`.
- Capture: Q4 multi-display stitched capture (one window per display), Q5 re-drag, Q29 frozen snapshot + real cursor.
- Editor: Q17 canvas accommodates all elements, Q7 shapes/arrows, Q8 erase, Q9 Gaussian blur radius 8 px, Q16 every item draggable/resizable/deletable, Q30-Q34 stage sizing, view memory, undo/redo, zoom/pan, text growth, sticky tools, group drag.
- Flow & clipboard: Q11 flow click replaces the single canvas, Q12/Q13 `Ctrl+C` copies the edited canvas, paste at native size at cursor, Q14 flow contents, Q25 external pastes become `uploads/`.
- Persistence: Q39 [[original-plus-actions-model]], Q28 originals untouched + auto-save + Save As, Q24 format versioning, Q36 durability.
- Browser: Q26 browser window, Q27 arrivals join the flow only on first edit, Q37 delete/permanent delete and Ctrl+wheel thumbnails.
- Quality & process: Q18 tested at birth, Q19 performance, Q20 npm supply-chain safety, Q21 code cleanliness, Q22 push only on request, Q23 feature branches, Q38 design document in the same commit.
- Undocumented sweep: Q40-Q61 (single-instance lock, startup fold, context menus, browser sort, caps, debounces, window sizes, known fit-zoom defect).

## Known contradictions and defects

- Q5 says top-left fixed — contradicted by code. Q7 says Arrows dropdown — it is a button. Q61 fit zoom uses `max` of ratios — a known defect, not a decision.

## See also

- [[tinyshot]] — the project entity.
- [[tinyshot-architecture]] — how the decisions are implemented.
- [[original-plus-actions-model]] — Q39 in depth.
