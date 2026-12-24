# TinyShot — agent instructions

## Testing (important)

- **Do NOT run the full e2e suite (`npm run test:e2e`) on every modification.** It launches Electron per scenario (~2 min). Run it **only when explicitly asked**.
- While developing a feature, test only that it works: `npm.cmd test` (unit, fast) + `npm.cmd run build`, plus a targeted CDP check for the feature itself (e.g. `node tests/e2e/run.mjs` filtered, or a single scenario via a small inline runner) and, at most, the few e2e scenarios most likely to be affected by the change.
- New e2e scenarios go in `tests/e2e/scenarios/` using the shared `tests/e2e/harness.mjs` — never one-off scripts in `Temp`.
- **Read `docs/writing_tests.md` before writing any test**, and record every framework-assumption failure (cause + mitigation) there when it happens.

## Commands

- Use `npm.cmd` (PowerShell blocks `npm.ps1`).
- `npm.cmd test` — vitest unit tests.
- `npm.cmd run build` — main + renderer TypeScript + asset copy.
- `npm.cmd run test:e2e` — full CDP e2e suite (only when asked).

## Conventions

- Renderer code compiles as ES modules from `src/renderer`; main/preload as CommonJS.
- Editor hotkeys use `e.code` (physical key) so the Russian layout works.
- Decisions are recorded one question at a time in `docs/tinyshot-decisions.md`.
- Read `docs/gotchas.md` before writing CDP capture/debug scripts or launching/maximizing Windows apps (the closed-WebSocket `evalJs` hang and the multi-monitor maximize traps bite every time).
