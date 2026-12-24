# TinyShot

> ⚠️ **Very rough first draft.** Expect rough edges, missing polish, and
> things that may change without notice.
>
> 🤖 **Entirely developed by an LLM.** The author has no idea how any of it
> works. If something breaks, the author is as baffled as you are.

A personal, cross-platform screenshotter. It lives in the system tray, captures a
region of the screen with a global hotkey, and opens a canvas editor so you can
annotate, blur, erase, and collage screenshots before saving.

> Windows 11 first; Linux support is planned. Portable only — no installer,
> no auto-update.

## Screenshots

Press **Ctrl + PrintScreen** and drag a region — the overlay freezes the
displays and dims everything except your selection:

![Region overlay](docs/screenshots/overlay.png)

Annotate in the editor (rectangles, arrows, text, blur, erase) — edits
autosave as a canvas beside the pristine original:

![Editor](docs/screenshots/editor.png)

Browse older screenshots by date, double-click to open, **Ctrl + C** to copy:

![Browser](docs/screenshots/browser.png)

## Launch

### Easiest (Windows, from source)

1. Install [Node.js 22+](https://nodejs.org) (includes `npm`).
2. Double-click **`launch-tinyshot.bat`**.

On first run it installs dependencies, then starts TinyShot. Later runs just
start it. TinyShot appears in the system tray (right-click the tray icon for
**Settings** / **Quit**).

### From source (terminal)

```bash
npm ci
npm start
```

`npm start` builds the app and launches Electron. To run the tests:

```bash
npm test
```

### Portable executable

```bash
npm run dist
```

This builds a portable `.exe` in the `release/` folder. Download it, run it —
no installation needed.

## Use

1. Press the hotkey — default **Ctrl + PrintScreen** (changeable in Settings).
2. Drag a rectangle over the area you want. The overlay freezes the displays
   and dims everything except your selection.
3. Click **✓** to accept, **▭** to re-drag, or **✕** to cancel.
4. The screenshot is saved as `YYYYMMDD_hhmmss.png` inside
   `Pictures/Screenshots/YYYYMMDD/` (changeable in Settings), and the editor
   opens on the monitor where it was taken.

### Editor

- Draw shapes (rectangle, ellipse), arrows, text, blur (Gaussian), and erase
  (transparent) regions.
- Every element can be dragged, resized, and deleted (`Delete`).
- **Ctrl + mouse wheel** zooms around the cursor.
- The strip below the canvas shows your recent 100 screenshots: click to
  select (Ctrl/Shift for several), double-click or **Enter** to open,
  **Ctrl + C** to copy, **Delete** to scrap. Your edits are kept in memory.
- **Browse…** opens the screenshot browser: a folder tree on the left,
  thumbnails on the right, double-click to open, **Ctrl + C** to copy for
  pasting into any canvas.
- **Ctrl + C** copies the flattened edited canvas to the system clipboard;
  **Ctrl + V** pastes at native size. Paste a TinyShot screenshot from
  another app and its drawing instructions come with it.
- Edits autosave as `<stem>_canvas.png` + scene JSON beside the original —
  the original PNG is never altered. Closing the editor returns to the tray.

## Development

```bash
npm ci        # install exact, pinned dependencies
npm test      # run the test suite (vitest)
npm run build # type-check and build (main + renderer)
```

See [`docs/tinyshot-decisions.md`](docs/tinyshot-decisions.md) for the design
decisions (Q1–Q27) and [`docs/npm-security.md`](docs/npm-security.md) for the
npm supply-chain rules this project follows.

## Requirements

- Windows 11 (Linux planned)
- Node.js 22+ and npm (for running from source)
- Git (for cloning)
