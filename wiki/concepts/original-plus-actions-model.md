---
title: Original + actions model
created: 2026-12-25
updated: 2026-12-25
type: concept
tags: [concept, decision, project]
sources: [raw/git/2026-12-25-tinyshot-code.md]
confidence: high
contested: false
contradictions: []
---

# Original + actions model

## Definition

An edited canvas is not a picture. It is the pristine original, identified only by a reference, plus a list of actions applied to it:

```
canvas = { ref: { stem, dateFolder } } + items[]
```

The scene (`<stem>_canvas.json`) carries one `base` item with only a `ref` (stem + date folder, never a path, never pixels) plus shape, arrow, text, blur, and erase items. `<stem>_canvas.png` is a derived export only — a flattened rendering for external apps, thumbnails, and Save As — never the source of truth.

## Why it matters

- Copying from another canvas brings only a reference to the original plus its actions, never actual pixels pasted into the other canvas. Editor `Ctrl+C` demotes `base` to `paste` with `ref: refOf(currentFile)`, `src: undefined`; flow and browser copy do the same demotion.
- The original PNG is never altered, so reverting to original is always lossless.

## Evidence

- Q39 in `docs/design_document.md`, recorded at commit `0e381b7`.^[raw/git/2026-12-25-tinyshot-code.md]
- Four known pixel leaks: (1) no-scene fallback embeds flattened `_canvas.png` as base64 `src`; (2) blur serializes its pixel patch; (3) external paste falls back to inline `src` pixels if the `uploads/` write fails; (4) `Ctrl+C` also writes flattened pixels for external apps.^[raw/git/2026-12-25-tinyshot-code.md]

## Related

- [[tinyshot]] — the project that implements this model.
- [[tinyshot-architecture]] — where the model sits in the capture/edit/persist pipeline.
