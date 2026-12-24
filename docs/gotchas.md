# Gotchas

Traps that have bitten repeatedly. Read before writing a CDP capture/debug
script or launching/maximizing a Windows app.

## 1. `evalJs` on a closed WebSocket hangs forever

In `tests/e2e/harness.mjs`, `connect()` returns `{ ws, send, evalJs }` where
`evalJs` awaits a `pending` promise that is only resolved when a message
arrives on the socket. After `ws.close()`, no message ever arrives — the
`await` never returns, no error is thrown, and the script hangs (observed
2m55s until the shell timeout).

Found it: line 57 closes `ed`'s WebSocket, then line 60 calls `evalJs` on it:

```js
ed.ws.close();                                        // line 57
const br = await connect(await waitForPage('browser'));
await ed.evalJs("window.tinyshot.openBrowserWindow()"); // line 60 — hangs forever
```

(Line numbers drift as the script is edited; the pattern is what matters.)

**Rule: never `ws.close()` before the last `evalJs`/`send` on that
connection.** If a connection must be closed early, reconnect first:

```js
await ed.evalJs("window.tinyshot.openBrowserWindow(); 'opened'");
await wait(1500);
const br = await connect(await waitForPage('browser'));
// ... only now close ed, if at all: ed.ws.close();
```

Closing a connection is safe only when nothing will ever call it again
(e.g. `ov.ws.close()` after the last overlay `evalJs`).

## 2. Opening and maximizing apps on a multi-monitor setup

`Start-Process notepad file.txt` inherits whatever monitor the last Notepad
window used. On this machine that is often the rotated secondary display,
so a plain `ShowWindow(3)` (maximize) maximizes Notepad on the *wrong*
display, and `SetWindowPos` alone does nothing useful while the window is
already maximized. Symptoms: a Steam sliver on the right edge, Notepad
shifted left, or the overlay shot showing the wrong monitor entirely.

**Recipe — kill, launch, restore, place, maximize:**

```powershell
Add-Type -AssemblyName System.Windows.Forms
Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 300
Start-Process notepad 'C:\path\demo.txt'
Start-Sleep -Milliseconds 1200   # wait for MainWindowHandle to be non-zero
Add-Type -Namespace W -Name A -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hgt, uint f);'
$p = Get-Process notepad | Select-Object -First 1
$b = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
[W.A]::ShowWindow($p.MainWindowHandle, 9)   # SW_RESTORE first: a maximized
                                            # window ignores SetWindowPos
[W.A]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, $b.X, $b.Y, $b.Width, $b.Height, 0x0040)  # SWP_NOZORDER
[W.A]::ShowWindow($p.MainWindowHandle, 3)   # SW_MAXIMIZE, now on primary
```

Points that matter:

- **Kill first.** Windows 11 Notepad opens a *tab* in the existing instance,
  so `Select-Object -First 1` may pick the old window and the demo file
  never becomes the visible one.
- **Restore (9) before `SetWindowPos`, maximize (3) after.** Reversing the
  order leaves the window maximized on its original display.
- **`PrimaryScreen.WorkingArea`, not `.Bounds`.** `Bounds` includes the
  taskbar, so the window overlaps it and looks shifted; `WorkingArea`
  excludes it. `PrimaryScreen` is the display with `y == 0` / `x > -100`
  here (primary sits at `(-8, 0)`), not necessarily display 0 or the
  leftmost one.
- **Pick the primary overlay the same way:** overlay targets arrive
  leftmost-first, so select by `window.screenX > -100`, not by index.
  `CopyFromScreen` ignores negative origins, so a demo app on a display
  with negative coordinates is invisible to captures anyway.
