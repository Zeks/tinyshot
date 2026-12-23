# npm Supply-Chain Security (checked 2026-12-23)

Safety is paramount: the first `npm install` in this repo was run **before** this check
(it pulled electron 35.7.5, konva 9.3.22, typescript 5.9.3, vitest 3.2.7,
electron-builder 26.18.0, @types/node 22.20.8). Treat that install as untrusted until
the lockfile is committed and `npm audit` is clean.

## Threats found (web research, 2026-12-23)

- **Shai-Hulud / Mini Shai-Hulud worm** (TeamPCP): compromised maintainer accounts
  published hundreds of malicious versions (May 2026: 600+ packages, incl. @tanstack,
  @antv; Aug 2026: keyv + 400+). Payload runs in `preinstall`/`install`/`postinstall`
  scripts, harvests npm/GitHub/cloud credentials, and self-publishes into the
  maintainer's other packages. Provenance can be *valid* (signed by a compromised
  workflow), so provenance ≠ benign.
- **npm 12** (latest as of Jul 2026): dependency lifecycle scripts, git deps and
  remote URL deps are **off by default**; `npm approve-scripts` allowlists go in
  `package.json` and must be committed. Local npm here is 11.19.0 (≥ 11.16.0, so the
  warnings/approve-scripts flow already applies).
- **`npm audit` is necessary, not sufficient**: it only catches known CVEs, never a
  malicious version published minutes ago.
- **Electron**: < 35.7.5 ASAR integrity bypass; 35.x CommonJS+ASAR DoS. 35.7.5 is
  patched for the ASAR bypass — still pin exact versions and re-audit often.

Sources: Devya (2026-08-30), Laura Esteves / npm 12 (2026-07-13), PkgPulse (2026-03-08),
Snyk/BleepingComputer/Microsoft Mini Shai-Hulud (2026-05), Elastic CHAINDROP (2026-08-04).

## Rules for this repo

1. **Never `npm install` blind.** Before any install: check this file / re-search,
   then `npm ci` from the committed `package-lock.json`.
2. **Exact pins** in `package.json` (no `^`/`~`) + committed lockfile, reviewed diff.
3. **Lifecycle scripts off by default**: `.npmrc` has `ignore-scripts=true`;
   allow-list only `electron` (binary download) and `esbuild` (vitest) via
   `npm approve-scripts`, committed in `package.json`. Run
   `npm rebuild` after approving.
4. **Cooldown**: prefer versions ≥ 3 days old (Shai-Hulud versions are pulled within
   hours–days); urgent CVE fixes get a documented override.
5. **Gate**: `npm audit --audit-level=high` and `npm audit signatures` must pass
   before every commit that touches dependencies.
6. Minimal deps: only konva + electron at runtime; everything else dev-only.
