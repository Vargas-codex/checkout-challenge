---
phase: 01-fundaciones-ci-y-contratos
reviewed: 2026-12-15T00:00:00Z
depth: standard
files_reviewed: 77
files_reviewed_list:
  - .github/pull_request_template.md
  - .github/workflows/ci.yml
  - .gitignore
  - .husky/commit-msg
  - .husky/pre-commit
  - .husky/pre-push
  - README.md
  - eslint.config.mjs
  - package.json
  - scripts/check-coverage-thresholds.cjs
  - scripts/guard-core.cjs
  - scripts/guard.cjs
  - scripts/jest.config.cjs
  - scripts/__tests__/check-coverage.test.cjs
  - scripts/__tests__/guard-cli.test.cjs
  - scripts/__tests__/guard-core.test.cjs
  - apps/api/eslint.config.mjs
  - apps/api/jest.config.cjs
  - apps/api/package.json
  - apps/api/tsconfig.json
  - apps/api/scripts/lint-boundaries.check.mjs
  - apps/api/src/app.e2e.test.ts
  - apps/api/src/app.module.ts
  - apps/api/src/create-app.ts
  - apps/api/src/main.ts
  - apps/api/src/shared/application/ports/clock.port.ts
  - apps/api/src/shared/domain/assert-never.ts
  - apps/api/src/shared/domain/async-result.ts
  - apps/api/src/shared/domain/async-result.test.ts
  - apps/api/src/shared/domain/email.ts
  - apps/api/src/shared/domain/index.ts
  - apps/api/src/shared/domain/money.ts
  - apps/api/src/shared/domain/quantity.ts
  - apps/api/src/shared/domain/result.ts
  - apps/api/src/shared/domain/result.test.ts
  - apps/api/src/shared/domain/result.types.test.ts
  - apps/api/src/shared/domain/value-objects.test.ts
  - apps/api/src/shared/infrastructure/http/contracts.test.ts
  - apps/api/src/shared/infrastructure/http/health.controller.ts
  - apps/api/src/shared/infrastructure/system-clock.ts
  - apps/web/eslint.config.mjs
  - apps/web/index.html
  - apps/web/jest.config.cjs
  - apps/web/package.json
  - apps/web/tsconfig.json
  - apps/web/vite.config.ts
  - apps/web/src/App.tsx
  - apps/web/src/App.test.tsx
  - apps/web/src/api/api.test.ts
  - apps/web/src/api/health.ts
  - apps/web/src/api/parse-api-error.ts
  - apps/web/src/config/env.ts
  - apps/web/src/config/parse-env.ts
  - apps/web/src/config/parse-env.test.ts
  - apps/web/src/main.tsx
  - apps/web/src/store/app-slice.ts
  - apps/web/src/store/hooks.ts
  - apps/web/src/store/store.ts
  - apps/web/src/store/store.test.ts
  - apps/web/src/styles/tokens.css
  - apps/web/src/vite-env.d.ts
  - apps/web/test/env.mock.ts
  - apps/web/test/file.mock.cjs
  - apps/web/test/setup.ts
  - packages/contracts/eslint.config.mjs
  - packages/contracts/jest.config.cjs
  - packages/contracts/package.json
  - packages/contracts/tsconfig.json
  - packages/contracts/src/common.ts
  - packages/contracts/src/contracts.test.ts
  - packages/contracts/src/customer.ts
  - packages/contracts/src/delivery.ts
  - packages/contracts/src/errors.ts
  - packages/contracts/src/health.ts
  - packages/contracts/src/index.ts
  - packages/contracts/src/product.ts
  - packages/contracts/src/transaction-status.ts
  - packages/contracts/src/transaction.ts
findings:
  critical: 1
  warning: 9
  info: 10
  total: 20
status: issues_found
---

# Phase 01: Code Review Report

**Reviewed:** 2026-12-15T00:00:00Z
**Depth:** standard
**Files Reviewed:** 77
**Status:** issues_found

## Summary

I reviewed the phase 1 foundations: the confidentiality and secret guard (core, CLI, Husky hooks, CI), the coverage-config gate, the API kernel (Result/AsyncResult, value objects, health endpoint, DI wiring), the web shell (env parsing, store, health thunk) and the shared Zod contracts.

The guard is well built. Git resolves from fixed paths, PR text goes in through `env:` and not `${{ }}` interpolation in `run:`, output is redacted and CI fails closed when the secret is missing. Its main weakness is the allowlist and scan-coverage holes, not the matching logic.

Key concerns:
- **Allowlist hole (critical).** A real sandbox key pasted into `.env.example` passes every guard layer.
- **Binary skip.** Files with a NUL byte are skipped entirely. On this Windows host, PowerShell redirection writes UTF-16 files, which contain NUL bytes.
- **Pre-push gap.** Pre-push checks only branch names, so content already reaches GitHub before CI can reject it.
- **Card token.** The card contract cannot stop a PAN sent in `token`.
- **Coverage gate.** The gate can be bypassed through `collectCoverageFrom` negations and CLI overrides.
- **Local dev.** The web app cannot reach the API in local dev: no proxy, no `/api` prefix, no CORS.

Tests were checked for false-positive assertions. None found. `rejects.toBeDefined()` in `api.test.ts:46` is weak but still discriminating.

## Critical Issues

### CR-01: `.env.example` allowlist exempts real-shaped payment keys from the secret scan

**File:** `scripts/guard-core.cjs:100-103` (with `.env.example:3-6`)
**Issue:** `ALLOWLIST` disables `KEY_PUBLIC_PRIVATE` and `KEY_EVENTS_INTEGRITY` for `.env.example`. That file is the most likely place for a developer to paste a real sandbox key by accident, for example while editing it next to `.env`. The exemption also serves no purpose: the committed placeholders (`pub_stagtest_xxx`, `stagtest_events_xxx`, ...) have no digit and are under 16/12 chars, so the `HAS_DIGIT` lookahead and length quantifiers already stop the rules from matching them. Today a real key in `.env.example` passes pre-commit, CI tree, and CI history. That breaks the "Secretos (REGLA DURA)" constraint.
**Fix:** Remove the entry, and keep placeholders digit-free so they never match:
```js
const ALLOWLIST = [
  { path: 'pnpm-lock.yaml', rules: ['HEX_LONG'] },
  { path: '.github/workflows/ci.yml', rules: ['HEX_LONG'] },
];
```
Add a test asserting that a real-shaped key in `.env.example` is reported.

## Warnings

### WR-01: Any file with a NUL byte bypasses term and secret scanning (UTF-16 on Windows)

**File:** `scripts/guard-core.cjs:154-156`, `scripts/guard.cjs:56-59`
**Issue:** `isBinary` returns true on any NUL in the first 8000 bytes, and `scanBuffer` then returns `[]` for staged, tree and dist modes. History mode has the same gap because `git log -p` prints "Binary files differ" for such blobs. UTF-16LE text always contains NULs. On this Windows host, Windows PowerShell `>`/`Out-File` writes UTF-16LE by default, so `Get-Content .env > notes.txt` produces a file whose keys and terms are never scanned. Someone could also hide a term in a text file by adding one NUL byte.
**Fix:** Before giving up, try decoding as UTF-16 when a BOM (`FF FE` / `FE FF`) is present or when NULs sit at alternating offsets, and scan the decoded text. Alternatively, fail on binary files whose extension is not an allowlisted binary type (`.png`, `.jpg`, `.webp`, `.avif`, `.ico`, `.woff2`).

### WR-02: pre-push checks only branch names, so leaked content is published before CI rejects it

**File:** `.husky/pre-push:1`, `scripts/guard.cjs:216-222`
**Issue:** Commits created with `--no-verify`, through an IDE that skips hooks, or before `.guard-terms` existed are pushed without any content check. CI then fails, but the forbidden term or secret is already on GitHub and needs a history rewrite to remove. For a confidentiality rule whose failure voids the submission, the last local gate should scan what is being pushed.
**Fix:** In `--stdin` mode, also scan the pushed range. For each `<localSha> <remoteSha>` pair, run `git log -p -U0 <remoteSha>..<localSha>`, or `<localSha> --not --remotes` for new branches, through the existing `scanHistory` logic (messages, authors, added lines).

### WR-03: History scan misses file names from renames, empty or deleted-only files, and evil merges

**File:** `scripts/guard.cjs:129-148`, `scripts/guard-core.cjs:180-193`
**Issue:** History file names are taken only from files that have added lines (`files.add(file)` inside the `added` loop). A pure rename, an added empty file, or a binary file never produces `+` lines, so its path, which may contain a term, is never scanned in history. `git log -p` also shows no diff for merge commits, so content introduced only in a merge resolution is not scanned. Separately, `addedLinesFromPatch` treats any `+++ ` line after a `--- ` line as a file header. Removed content `-- x` followed by added content `++ b/pnpm-lock.yaml` is enough to relabel the following lines into an allowlisted path, and the spoofed header line itself is not scanned.
**Fix:** Add a separate pass, `git log --all --name-only --format=%x01%h -M`, to scan every path ever touched. Add `--diff-merges=first-parent` (or `-m`) to the patch log. Parse headers from `diff --git a/... b/...` lines, not from `+++ ` after `--- `.

### WR-04: Card contract accepts a PAN in `token`

**File:** `packages/contracts/src/transaction.ts:17-23`
**Issue:** `.strict()` blocks `number`/`cvc`/`expiry` keys, but `token: z.string().min(1).max(200)` accepts `"4242424242424242"`. A frontend bug, such as passing the raw input instead of the tokenizer result, would send the full PAN to the backend, where it would be persisted and possibly logged. This is exactly what the "Datos de tarjeta" constraint forbids, and the contract is the one place that could reject it structurally. `customer`/`delivery` free-text fields have the same gap.
**Fix:**
```ts
const LOOKS_LIKE_PAN = /(?:\d[ -]?){12,19}/;
token: z.string().min(1).max(200)
  .regex(/^[A-Za-z0-9_-]+$/)
  .refine((t) => !LOOKS_LIKE_PAN.test(t), 'token must not contain card digits'),
```
Add a test that a 16-digit token is rejected.

### WR-05: Coverage-config gate can be bypassed without lowering thresholds

**File:** `scripts/check-coverage-thresholds.cjs:60-73`, `96-107`
**Issue:**
- **Negations.** `collectCoverageFrom` only needs one entry starting with `src/`. `['src/**/*.ts', '!src/**/*.ts']`, or `'!src/**/*.module.ts'` and `'!src/**/*.controller.ts'`, passes even though CLAUDE.md forbids excluding modules and controllers.
- **CLI overrides.** `test:cov` only has to contain `--coverage`, so `jest --coverage --config other.cjs`, `--coverageThreshold='{}'` or `--collectCoverageFrom=...` override the checked file. So does `--coverage=false`.
- **Infra skipped.** `infra` is a pnpm workspace member (`pnpm-workspace.yaml:4`), but `packageDirs` only walks `apps/` and `packages/`, so infra is never checked once it gets a `package.json`.

**Fix:**
- Reject any `!src/...` negation other than `*.d.ts`, `*.test.*`, `main.ts`, `lambda.ts` and `config/env.ts`.
- Require `test:cov` to match exactly `jest --coverage --ci` (optionally `--passWithNoTests`), and reject `--config`, `-c`, `--coverageThreshold`, `--collectCoverageFrom` and `--coverage=false`.
- Read the workspace globs from `pnpm-workspace.yaml`, or add `infra`.

### WR-06: Local dev web app can never reach the API

**File:** `apps/web/src/config/parse-env.ts:5`, `apps/web/vite.config.ts:4-7`, `apps/api/src/create-app.ts:10-14`, `apps/api/src/main.ts:4`
**Issue:**
- **Default base.** The web default base is `/api`. Vite has no `server.proxy`, so in `pnpm dev` the `/api/health` request goes to Vite's HTML fallback: 200 with `index.html`, `res.json()` throws, and the API shows as down.
- **No prefix.** The API has no global prefix, so it serves `/health`, not `/api/health`.
- **No CORS.** Setting `VITE_API_BASE_URL=http://localhost:3000` does not help: `createApp` never calls `enableCors`, so the browser blocks the cross-origin call from `:5173`.

The README's "pnpm dev" flow therefore always shows "API: no disponible". The prefix mismatch will also matter for the CloudFront/API Gateway path mapping.

**Fix:** Pick one convention and wire both sides:
```ts
// vite.config.ts
server: { proxy: { '/api': { target: 'http://localhost:3000', rewrite: (p) => p.replace(/^\/api/, '') } } },
```
Or call `app.setGlobalPrefix('api')` in `createApp`. If an absolute base URL stays supported, add `enableCors({ origin: allowedOrigins })`.

### WR-07: `parseEnv` accepts protocol-relative URLs as "relative paths"

**File:** `apps/web/src/config/parse-env.ts:8-10`
**Issue:** `url.startsWith('/')` accepts `//evil.example` and `/\evil.example`. Browsers resolve these as cross-origin hosts over the page's scheme, which defeats the "relative or https or local http" intent the tests describe. Also, `'/'` becomes `''` after the trailing-slash strip.
**Fix:**
```ts
const isRelative = /^\/(?![/\\])/.test(url);
return isRelative || url.startsWith('https://') || LOCAL_HTTP.test(url);
```
Add tests for `//host` and `/\host`.

### WR-08: Branch protection and pre-push both allow direct pushes to `main`

**File:** `README.md:57-75`, `scripts/guard-core.cjs:158-163`
**Issue:** The documented protection sets `enforce_admins: false` and `required_pull_request_reviews: null`. The repo owner, who is the only committer, can push straight to `main` without a PR. `checkBranchName` explicitly accepts `main` in pre-push. The "Historial (REGLA DURA)" constraint requires branch + PR per feature, and nothing enforces it.
**Fix:** Have pre-push reject pushes whose remote ref is `refs/heads/main`, unless an explicit escape env var is set. Document `enforce_admins: true` with `required_pull_request_reviews: { "required_approving_review_count": 0 }`, so a PR is mandatory even with no reviewer.

### WR-09: CI checkout persists the GITHUB_TOKEN while dependency and test code runs

**File:** `.github/workflows/ci.yml:21`, `43-45`
**Issue:** `actions/checkout` defaults to `persist-credentials: true`, which writes the token into `.git/config`. The `quality` job then runs `pnpm install`, the build and every test, so any compromised dependency can read the token. `contents: read` limits the damage, but the token is not needed after checkout.
**Fix:** Add `with: { persist-credentials: false }` to both checkout steps.

## Info

### IN-01: `ci.yml` HEX_LONG allowlist covers the whole file

**File:** `scripts/guard-core.cjs:105-106`
**Issue:** Any 32+ hex secret in `ci.yml` is exempt, not just the `uses: ...@<sha>` pins.
**Fix:** Exempt only 40-char SHAs on `uses:` lines, for example via the existing `gitShaExempt` path for this file.

### IN-02: Guard error messages are not redacted

**File:** `scripts/guard.cjs:277-279`
**Issue:** `err.message` from fs errors (`ENOENT`/`EACCES` include the path) is printed raw. A path containing a term variant (not the exact masked string) would leak into logs.
**Fix:** `stderr.write(\`guard: error: ${core.redact(err.message, ctx.termRules)}\n\`)`.

### IN-03: Dist scan ignores file names, and the API bundle is never scanned

**File:** `scripts/guard.cjs:170-189`, `.github/workflows/ci.yml:36`
**Issue:** `scanDist` never calls `scanName`, so chunk names derived from module names are not checked. The CI step only scans `dist` and `apps/web/dist`. `apps/api` has no `build` script yet, so the Lambda bundle will not be scanned unless this step is updated.
**Fix:** Scan the relative names in `scanDist`, and run `guard dist` with no arguments so it discovers every `apps/*/dist`.

### IN-04: `commit-msg` drops every `#` line, even under verbatim cleanup

**File:** `scripts/guard.cjs:79-86`
**Issue:** With `--cleanup=verbatim`, or a different `core.commentChar`, `#` lines stay in the commit but are not scanned. CI history catches this later.
**Fix:** Scan the raw message, or read `core.commentChar` and the cleanup mode.

### IN-05: `Quantity.create` does not validate `max`

**File:** `apps/api/src/shared/domain/quantity.ts:19-27`
**Issue:** With `max` = `NaN`, `n > NaN` is false, so any integer >= 1 is accepted. `Infinity` also lets unsafe integers through.
**Fix:** Guard that `Number.isSafeInteger(options.max) && options.max >= MIN`, and use `Number.isSafeInteger(n)`.

### IN-06: `Money` arithmetic ignores currency and hardcodes COP

**File:** `apps/api/src/shared/domain/money.ts:31-46`
**Issue:** `add` does not compare `currency`, and `checked` always builds `'COP'`. This is harmless while `Currency = 'COP'`, but it silently stops being correct when the union grows.
**Fix:** Pass `this.currency` through `checked`, and return an error on a currency mismatch.

### IN-07: The health thunk loses the HTTP status of API errors

**File:** `apps/web/src/api/health.ts:10`, `apps/web/src/store/app-slice.ts:12-15`
**Issue:** It throws a plain object, not an `Error`. RTK's `miniSerializeError` keeps only `name/message/stack/code`, so `status` and `requestId` are dropped from `action.error`. Later thunks that copy this pattern will not be able to tell 409 from 500.
**Fix:** Use `rejectWithValue(apiError)` in thunks, and type `rejectValue: ApiError`.

### IN-08: Domain `Email` is much looser than the contract's `z.email()`

**File:** `apps/api/src/shared/domain/email.ts:11-17`
**Issue:** It accepts `a<b>@x.com`, `a@b..c` and `a@-x.com`. If a use case builds `Email` from data that did not go through the contract, for example a webhook or DB, invalid addresses enter the domain.
**Fix:** Reject control characters, `<>()[],;:"` and consecutive dots, or document that contract validation is a precondition.

### IN-09: `assertNever` can throw a different error or leak data

**File:** `apps/api/src/shared/domain/assert-never.ts:2`
**Issue:** `JSON.stringify` throws on BigInt or circular values, which hides the real error. It also serializes whole objects, which may contain customer PII, into error messages that end up in logs.
**Fix:** Log only the discriminant: `(value as { kind?: unknown })?.kind ?? typeof value`.

### IN-10: `PORT=""` makes the API listen on a random port

**File:** `apps/api/src/main.ts:4`
**Issue:** `Number('')` is `0`, and `??` does not replace empty strings.
**Fix:** `Number(process.env.PORT || 3000)`, and validate that the result is a positive integer.

---

_Reviewed: 2026-12-15T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
