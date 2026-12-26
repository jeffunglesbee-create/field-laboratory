# Session hook upgrade — hash-based npm install skip

**Date:** 2026-12-26
**Scope:** `scripts/install_pkgs.sh`

## What changed

`install_pkgs.sh` now checks sha256 hashes of `package.json` and `package-lock.json`
before running `npm install`. Also skips `dotnet tool restore` when fable is already
present. Second and subsequent session starts skip all installs.

## Verified

1. First run: npm install runs, hash file written to `node_modules/.session-start.sha256`
2. Second run: exits immediately (no npm install)
3. After modifying package.json: npm install re-runs
4. `node scripts/check-no-bdl.mjs --self-test` — 42/42
