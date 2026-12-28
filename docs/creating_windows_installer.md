# Creating the Windows installer

How the NSIS installer is built, and every trap hit while getting it to
work. Decisions live in `docs/design_document.md` (Q72); this file is
the how-to / gotchas companion. Read it before touching
`package.json`'s `build` field, `build/installer.nsh`, or
`scripts/make-icon.mjs`.

## TL;DR

```powershell
npm.cmd run make-icon   # only if the icon changed (see trap 2)
npm.cmd run dist        # npm run build && electron-builder --win nsis
```

Output: `release/TinyShot Setup 0.1.2.exe` (~116 MB, unsigned).
`release/` is gitignored. `electron-builder 26.18.0` is already a pinned
devDependency — no new tooling to install. No separate Node.js install
is needed on the target machine: Electron bundles its own Node runtime
and Chromium, the only runtime dependency is `konva` (pure JS), there
are no native `.node` modules, and the cursor grabber is
PowerShell/Win32.

## Configuration

`package.json`:

- `"dist": "npm run build && electron-builder --win nsis"`.
- `build.win.target: "nsis"`, `build.win.icon: "build/icon.png"`.
- `build.nsis`: `include: "build/installer.nsh"`, `oneClick: false`
  (wizard), `allowToChangeInstallationDirectory: true`,
  `createDesktopShortcut: true`, `shortcutName: "TinyShot"`.
- `build.appId: "com.tinyshot"`, `build.directories.output: "release"`.

`build/installer.nsh` adds a screens-folder page and seeds
`userData/settings.json` (see "Screens-folder page" below). The
decision record is Q72 in `docs/design_document.md` (supersedes Q10,
portable-only).

## Traps

### 1. The edit tool writes a UTF-8 BOM into `package.json`

**Symptom:** `@electron/rebuild` dies immediately:

```
Unexpected token '﻿', "﻿{ "nam"... is not valid JSON
  at readPackageJson (…/node_modules/@electron/rebuild/lib/read-package-json.js:6:21)
```

**Cause:** editing `package.json` with the edit tool prepends a UTF-8
BOM (`EF BB BF`); `@electron/rebuild`'s `JSON.parse` chokes on it
(plain `npm`/`tsc` tolerate it, which is why `npm run build` still
passes).

**Fix:** strip the BOM after every `package.json` edit:

```powershell
$p = 'package.json'; $b = [System.IO.File]::ReadAllBytes($p)
if ($b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF) {
  [System.IO.File]::WriteAllBytes($p, $b[3..($b.Length-1)])
}
```

**Check:** `git diff --stat package.json` should show only the intended
lines, and `npm.cmd run dist` gets past "installing native
dependencies".

### 2. The icon must be at least 256×256

**Symptom:**

```
⨯ Icon must be at least 256x256 pixels, provided: 32x32
```

**Cause:** the original `build/icon.png` was 32×32 (fine for a tray
icon, too small for an installer). electron-builder converts it to a
multi-resolution `.ico` for the installer and requires ≥256×256 input.

**Fix:** `scripts/make-icon.mjs` generates a 256×256 PNG
(`const SIZE = 256`, crosshair drawn relative to `SIZE / 2` so the
design scales). Regenerate with `npm.cmd run make-icon` — the PNG is
committed, the script is the source of truth. Note the edit-tool BOM
trap (1) does not apply to `.mjs`/`.nsh` files, but verify anyway.

### 3. First build downloads a lot; network flakes look like build errors

**Symptom:** after `downloaded label=electron progress=100%`, a bare

```
⨯ failedTask=build stackTrace=RequestError: … at TLSSocket.socketErrorListener
```

with no label saying what was being downloaded.

**Cause:** after the Electron zip, electron-builder downloads NSIS
3.0.4.1, nsis-resources 3.4.1, the icons bundle, 7zip and winCodeSign
(rcedit) from GitHub. A dropped connection mid-download aborts the
whole build.

**Fix:** just re-run `npm.cmd run dist`. Everything is cached under
`%LOCALAPPDATA%\electron-builder\Cache` and `%LOCALAPPDATA%\electron\Cache`,
so retries are fast once the cache is warm. Confirm the network is up
first (`curl.exe -sI https://github.com`).

### 4. `npx` is blocked by PowerShell execution policy

**Symptom:** `npx : File C:\Program Files\nodejs\npx.ps1 cannot be loaded
because running scripts is disabled`.

**Fix:** use `npm.cmd` everywhere, or call the CLI directly:
`node node_modules\electron-builder\cli.js --win nsis`.

### 5. NSIS warnings are errors

**Symptom:**

```
warning 6010: install function "ScreensFolderCreate" not referenced - zeroing code out
Error: warning treated as error
```

**Cause:** electron-builder compiles with warnings-as-errors, and the
custom include is compiled **twice** — once for the installer, once for
the uninstaller (with `BUILD_UNINSTALLER` defined).

**Fix:** guard installer-only code:

```nsis
!ifndef BUILD_UNINSTALLER
Var screensFolder …
Function ScreensFolderCreate …
!macro customPageAfterChangeDir …
!endif
```

The `Var` declarations must be inside the guard too — an unused
variable in the uninstaller build is `warning 6001`, also fatal.
`customInstall` / `WriteSeedSettings` can stay outside: they are only
inserted in the installer's `installSection.nsh`.

### 6. `nsDialogs::Browse` does not exist in NSIS 3

**Symptom:**

```
Plugin function not found, cannot call nsDialogs::Browse
!include: error in script: "…\build\installer.nsh" on line 35
```

**Cause:** NSIS 3's `nsDialogs.dll` exports `SelectFolderDialog` /
`SelectFileDialog`, not `Browse` (check the DLL's string table — it
imports `SHBrowseForFolderW` but only exports `Create`, `Show`, …).

**Fix:**

```nsis
nsDialogs::SelectFolderDialog "1" $screensFolder "Choose screens folder" "DIRECTORY"
Pop $0
${If} $0 != error
  ${NSD_SetText} $screensFolderText $screensFolder
${EndIf}
```

### 7. `$ALLUSERS_APPDATA` is not a predefined NSIS variable here

**Symptom:**

```
warning 6000: unknown variable/constant "ALLUSERS_APPDATA\TinyShot\settings.json"
```

**Fix:** read `%ProgramData%` from the environment:

```nsis
ReadEnvStr $0 "ProgramData"
${IfNot} ${FileExists} "$0\TinyShot\settings.json"
  CreateDirectory "$0\TinyShot"
  !insertmacro WriteSeedSettings "$0\TinyShot\settings.json"
${EndIf}
```

### 8. `MUI_HEADER_TEXT` is not defined yet in the custom include

**Cause:** electron-builder's `nsis.include` file is prepended to the
generated script (`sharedHeader`) **before** `installer.nsi` includes
`MUI2.nsh`. Macros from MUI2 are therefore undefined when the custom
file's `Function` bodies are preprocessed.

**Fix:** use plain `nsDialogs` controls for the page header
(`${NSD_CreateLabel}`), not `!insertmacro MUI_HEADER_TEXT`. Similarly,
`nsDialogs.nsh` and `LogicLib.nsh` are safe to `!include` at the top —
they are standalone and re-inclusion is harmless.

### 9. Hook macro names and insertion points

electron-builder only invokes these macros by exact name:

| Macro | Inserted by | Where |
|---|---|---|
| `customPageAfterChangeDir` | `assistedInstaller.nsh` | After the install-directory page, before the instfiles page |
| `customInstall` | `installSection.nsh` | In the `install` section, after files are extracted |

A page is declared inside the macro with
`Page custom ScreensFolderCreate ScreensFolderLeave` (create /
leave functions). Other hooks exist (`customWelcomePage`,
`customFinishPage`, `customUnWelcomePage` …) but are not used.
`nsDialogs::Create 1018` + `Pop $dialog`; abort if `$dialog == error`.

### 10. Seeding `settings.json`: two locations, never overwrite

Electron's `userData` is `%APPDATA%\TinyShot` for per-user installs
and `%ProgramData%\TinyShot` for per-machine installs
(`src/main/state.ts:52`). The installer therefore seeds **both**,
only where `settings.json` does not already exist yet (reinstalls and
upgrades keep their settings). `FileOpen … w` truncates, so the
`${IfNot} ${FileExists}` guard must come first.

The seed is written with `FileWrite`, one line at a time, newlines as
`$\r$\n`, and `$screensFolder` expanded at runtime:

```nsis
FileWrite $1 '  "targetFolder": "$screensFolder",$\r$\n'
```

Keep the seed in sync with `DEFAULT_SETTINGS` in
`src/shared/settings.ts` (hotkey `ctrl+printscreen`, `flowThumbSize`
120, `captureWithCursor: true`). `parseSettings` validates on load, so
a malformed seed would silently fall back to defaults — but a wrong
`targetFolder` would not be noticed until a capture.

### 11. Silent installs skip the page

`/S` runs no pages, so `$screensFolder` stays empty and `customInstall`
reuses an existing install's folder first (Q80, via
`LoadExistingScreensFolder`), falling back to
`$PROFILE\Pictures\Screenshots` only when no `settings.json` exists.
That fallback is duplicated in `ScreensFolderCreate`,
`ScreensFolderLeave` and `customInstall` — keep all three in sync.

### 12. Unsigned → SmartScreen

No code-signing certificate is configured, so electron-builder prints
`no code signing certificate configured, signing is skipped` and
Windows SmartScreen warns on first launch. Expected until signing is
added. Also expected: `author is missed in the package.json`.

### 13. `FileWrite` turns `\t` in a path into a literal tab

**Symptom:** picking `E:\testshots` in the page wrote
`E:` + tab + `estshots` into `settings.json` (and created a
tab-named folder).

**Cause:** `FileWrite` (and `CreateDirectory`) `UnEscape` their string
arguments at runtime, *after* variable expansion — so `\t` in the
expanded value becomes a tab, `\n` a newline, `\\` a single backslash.
The compile-time `$\t`/`$\r`/`$\n` escapes are a different mechanism
(NSIS Chapter 4, "Constants Used in Strings") and do not protect a
runtime value.

**Fix (NSIS Wiki, `StrRep`):** double every backslash in `$screensFolder`
once, right after the page's leave function reads the text field (and
in the `customInstall` silent fallback, which has no page):
`!insertmacro FUNCTION_STRING_StrRep_Call $screensFolder $screensFolder '\' '\\'`. `UnEscape` then
collapses `\\` back to `\` and leaves `\t` alone. `StrRep`/`StrStr` come
from `StrFunc.nsh` (see trap 15) - the doubling must happen exactly once
per path, so `customInstall` doubles only inside its `${If} $screensFolder == ""` block (the page path is already doubled by `ScreensFolderLeave`).

**Check:** temporarily set the silent fallback default to
`$PROFILE\testshots`, build, silent-install, and confirm with
`python -c "import json; print(repr(...['targetFolder']))"` that the
result is `'C:\\Users\\zeks\\testshots'` (`\\t` = real backslash),
then revert the default and rebuild.

### 14. Seed-only-if-missing lets a dev-run `settings.json` survive

**Symptom:** the page correctly showed `E:\testshots`, install
completed, but the installed app still used
`C:\Users\zeks\Pictures\Screenshots` (the dev default).

**Cause:** `customInstall` seeded only where `settings.json` did not
exist yet. A dev run (`electron .`) writes
`%APPDATA%\tinyshot\settings.json` (same case-insensitive directory as
`%APPDATA%\TinyShot`), so the seed was skipped and the app read the
stale dev file. The page was fine; the seed guard was the bug.
(Dev builds now use `%APPDATA%\tinyshot-dev` instead — Q73 — so this
can only bite for legacy dev folders.)

**Fix:** seed unconditionally in both `%APPDATA%\TinyShot` and
`%ProgramData%\TinyShot` — the page choice wins on every install.

**Check:** with an existing seed (`E:\testshots`), drive the wizard
interactively (screen capture + clicks, restore only, no maximize) and
confirm the seed is overwritten with the page default.

### 15. `StrFunc.nsh` and the `ReadTargetFolderFrom` parser (Q80)

`!include StrFunc.nsh` only **defines** macros — the functions must be
activated, installer-only:

```nsis
!ifndef BUILD_UNINSTALLER
!insertmacro FUNCTION_STRING_StrStr
!insertmacro FUNCTION_STRING_StrRep
```

and calls must use the `_Call` insertmacros
(`!insertmacro FUNCTION_STRING_StrStr_Call $out $in $needle`), not
`${StrStr}` / `${StrRep}`, which expand to the 0-parameter definition
macros and fail with `resolving install function "StrStr"`.

`ReadTargetFolderFrom` (reads `targetFolder` from an existing
`settings.json`) had two silent bugs — empty result, no error:

1. The result was `Push`ed **after** `Pop $7` … `Pop $1` restored the
   saved registers, so `Push $4` returned `$4`'s pre-function value.
   Stash the result in `$0` (path/handle by then) before the pops.
2. Extraction started **at** the value's opening quote, so
   `StrCmp $7 '"' rtfd_found` fired on the first character with `$4`
   still empty. Skip one more character after the `": ` / `":"` skip.

`StrStr` returns the substring **including** the needle, so the
`"" 3` / `"" 2` skips are correct. Debug with a standalone `makensis`
script extracting the function (log `$1`/`$2`/`$3`/`$4` at each label).

## Verifying

Silent install (validates `customInstall` + the seed, not the page):

```powershell
Remove-Item "$env:APPDATA\TinyShot\settings.json" -ErrorAction SilentlyContinue
Remove-Item "$env:ProgramData\TinyShot\settings.json" -ErrorAction SilentlyContinue
Start-Process -Wait "release\TinyShot Setup 0.1.2.exe" -ArgumentList '/S','/currentuser'
Get-Content "$env:APPDATA\TinyShot\settings.json"      # both files must exist
Get-Content "$env:ProgramData\TinyShot\settings.json"  # targetFolder = default
Test-Path "$env:USERPROFILE\Pictures\Screenshots"      # folder created
```

Then uninstall and clean up:

```powershell
Get-Process TinyShot -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process -Wait "$env:LOCALAPPDATA\Programs\TinyShot\Uninstall TinyShot.exe" -ArgumentList '/S'
```

**Not yet verified:** clicking through the interactive wizard and
picking a non-default folder with Browse. The page compiles and the
silent path is proven; the GUI path has not been exercised by hand.

## Publishing a GitHub release (do NOT install `gh`)

The remote is SSH (`git@github.com:Zeks/tinyshot.git`), so `git push`
needs no token — but a GitHub **release** is an API call. The user has a
`GITHUB_TOKEN` saved for this project in OpenChamber: ask for it with
`secret.run` (env name exactly `GITHUB_TOKEN`) and reuse it. Do not
install `gh` via winget, and do not run `gh auth login --web` — the
device-flow command blocks waiting for a browser click and the user
interrupts it.

```powershell
# Tag (no token needed), then, with $env:GITHUB_TOKEN set by secret.run:
git tag v0.1.3 <version-bump-commit>; git push origin v0.1.3
$h = @{ Authorization = "Bearer $env:GITHUB_TOKEN"; Accept = 'application/vnd.github+json' }
try { $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/Zeks/tinyshot/releases/tags/v0.1.3" -Headers $h }
catch { # 404: create it
  $body = @{ tag_name = 'v0.1.3'; name = 'TinyShot 0.1.3'; draft = $false; prerelease = $false; body = '…' } | ConvertTo-Json
  $rel = Invoke-RestMethod -Method Post -Uri 'https://api.github.com/repos/Zeks/tinyshot/releases' -Headers $h -ContentType 'application/json' -Body $body
}
$up = $rel.upload_url -replace '\{.*\}$', ''
$url = $up + '?name=' + [uri]::EscapeDataString('TinyShot Setup 0.1.3.exe')
curl.exe -sS -X POST -H "Authorization: Bearer $env:GITHUB_TOKEN" -H 'Content-Type: application/octet-stream' `
  --data-binary '@release\TinyShot Setup 0.1.3.exe' $url | ConvertFrom-Json
```

Traps:

- `Invoke-RestMethod` throws a terminating `WebException` on 404, so
  `-ErrorAction SilentlyContinue` does **not** suppress it — wrap the
  GET in `try/catch`.
- The asset name has spaces: an unencoded `?name=TinyShot Setup …`
  makes curl fail with `URL rejected: Malformed input` (exit 3).
  URL-encode with `[uri]::EscapeDataString`.
- GitHub normalizes spaces in uploaded asset names to dots
  (`TinyShot.Setup.0.1.3.exe`); verify `size` and `state=uploaded`
  in the response instead of expecting the exact filename.
