# TinyShot — agent instructions

## No subagents (important)

- **Do NOT run subagents.** Do all work in this session, directly. Never delegate to a child/explore/general agent.

## No automatic commits or pushes (important)

- **Never commit, push, merge, or tag on your own.** Leave changes
  uncommitted and unpushed in the working tree and report them.
- Only do it when the user explicitly says so in that message
  ("commit", "push", "merge", "tag", "release"). A request to build,
  test, fix, or document is **not** permission to commit or push.
- Work on a feature branch, never directly on `master`; ask before
  merging. (Q22, Q23.)

## npm security — mandatory (important)

- **Read `docs/npm-security.md` before installing anything** — before any
  `npm install`, `npm i`, dependency addition, or version upgrade. Follow
  its rules (exact pins, committed lockfile, `ignore-scripts`, cooldown,
  `npm ci` + `npm audit` gate), and update it when the install is done.
- **npm is just one vector.** Before installing *anything* (any package,
  tool, binary, script, or dependency), do a cursory Google search for
  recent security breaches of the technology you are about to install.
  **Abort immediately if it can currently be compromised, and warn the
  user** — do not install it anyway.

## Design document — mandatory (important)

- The design document is `docs/design_document.md` (recreated from `docs/tinyshot-decisions.md` and the commits). **Read it before starting any work** — it records what was *decided*, not just what the code does.
- **Any work that changes, introduces, or removes a direction or a feature MUST update `docs/design_document.md` in the same commit.** A code commit without its decision recorded is not done — never merge it, and never leave the update for a follow-up commit.
- This covers: user-visible behaviour, defaults, limits/caps, hotkeys and gestures, tools, windows, storage/file layout and formats, persistence/save behaviour, capture behaviour, performance and cleanliness rules, and anything that supersedes, narrows, or widens a recorded Q. If in doubt, record it.
- Pure bug fixes that only restore already-recorded behaviour, and implementation-only refactors that preserve recorded behaviour, need no new Q — but if the fix changes behaviour relative to a recorded Q, that Q must be revised.
- Recording means: add a new Q with the next number (or revise the superseded Q in place, marked as revised/superseded — do not leave the old text standing), update the Decision register, and remove anything the change settles from “Still assumed”. Cite the Q number in the commit message.
- `README.md`, `AGENTS.md`, `docs/gotchas.md`, and `docs/writing_tests.md` are **not** the design document — a decision recorded only there does not count.

## Record debugging discoveries — mandatory (important)

- **After verification, do a post-verification documentation pass.**
  Recording the decision *before* building is not enough: every bug,
  trap, or surprising behaviour found while debugging/building/testing
  (e.g. the Q80 `ReadTargetFolderFrom` parser bugs) must be recorded
  in a file **before** reporting done and before any commit/merge/push.
- Where it goes:
  - `docs/gotchas.md` — every trap hit (cause + fix), even if already
    mentioned in chat.
  - The relevant guide — e.g. `docs/creating_windows_installer.md`
    for installer traps, `docs/writing_tests.md` for test-framework
    failures.
  - `docs/design_document.md` — only if it changes/decides behaviour.
- **A bug mentioned only in the final chat report counts as
  unrecorded.** If the user has to ask "did you record it?", it failed.
- Before reporting done, re-read the diff and ask: "what did debugging
  teach me that the code alone does not show?" — write each answer down.

## Testing (important)

- **Kill EVERY TinyShot instance before testing — installed AND dev.**
  Every instance of TinyShot must be closed before any test or manual
  launch, every time, no exceptions. The installed build
  (`C:\Users\zeks\AppData\Local\Programs\TinyShot\TinyShot.exe`, process
  name `TinyShot`) and the dev build (process name `electron`) both
  register the global hotkey, and the first one wins — killing only
  `electron` leaves the installed app holding `Ctrl+PrintScreen`, so the
  dev overlay never appears and `waitForPage('overlay')` times out.
  Run this first and verify nothing remains:
  `Get-Process TinyShot,electron -ErrorAction SilentlyContinue | Stop-Process -Force`
  then `Get-Process TinyShot,electron -ErrorAction SilentlyContinue`
  must print nothing. `tests/e2e/harness.mjs` `launch()`/`kill()` do
  this now, but any manual launch or one-off script outside the harness
  must do it explicitly first. (Q76, `docs/writing_tests.md` #13.)
- **Do NOT run the full e2e suite (`npm run test:e2e`) on every modification.** It launches Electron per scenario (~2 min). Run it **only when explicitly asked**.
- While developing a feature, test only that it works: `npm.cmd test` (unit, fast) + `npm.cmd run build`, plus a targeted CDP check for the feature itself (e.g. `node tests/e2e/run.mjs` filtered, or a single scenario via a small inline runner) and, at most, the few e2e scenarios most likely to be affected by the change.
- New e2e scenarios go in `tests/e2e/scenarios/` using the shared `tests/e2e/harness.mjs` — never one-off scripts in `Temp`.
- **Read `docs/writing_tests.md` before writing any test**, and record every framework-assumption failure (cause + mitigation) there when it happens.

## Commands

- Use `npm.cmd` (PowerShell blocks `npm.ps1`).
- `npm.cmd test` — vitest unit tests.
- `npm.cmd run build` — main + renderer TypeScript + asset copy.
- `npm.cmd run test:e2e` — full CDP e2e suite (only when asked).
- `npm.cmd run dist` — build the NSIS installer (`release/`). **Read
  `docs/creating_windows_installer.md` before building or changing the
  installer** — the BOM, 256px-icon, NSIS-3 and warnings-as-errors traps
  bite every time.

## Conventions

- Renderer code compiles as ES modules from `src/renderer`; main/preload as CommonJS.
- Editor hotkeys use `e.code` (physical key) so the Russian layout works.
- Read `docs/gotchas.md` before writing CDP capture/debug scripts or launching/maximizing Windows apps (the closed-WebSocket `evalJs` hang and the multi-monitor maximize traps bite every time).
