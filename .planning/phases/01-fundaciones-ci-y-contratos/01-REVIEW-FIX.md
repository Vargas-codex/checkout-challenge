---
phase: 01-fundaciones-ci-y-contratos
fixed_at: 2026-12-16T02:28:23Z
review_path: .planning/phases/01-fundaciones-ci-y-contratos/01-REVIEW.md
iteration: 1
findings_in_scope: 10
fixed: 10
skipped: 0
status: all_fixed
---

# Phase 01: Code Review Fix Report

**Fixed at:** 2026-12-16T02:28:23Z
**Source review:** .planning/phases/01-fundaciones-ci-y-contratos/01-REVIEW.md
**Iteration:** 1

**Summary:**

- Findings in scope: 10 (CR-01, WR-01..WR-09; Info findings are out of scope)
- Fixed: 10
- Skipped: 0
- One item needs a user decision: the GitHub-side branch protection for WR-08. Only the code side was changed.

All commits are on `fix/phase-01-review`. Commitlint rejects an uppercase-first subject, so each finding ID goes at the end of the subject, e.g. `fix(guard): ... (CR-01)`.

Final verification (all green): `pnpm turbo run lint typecheck test:cov build --force`, `pnpm test:scripts` (107 tests, 98.0% statements / 97.1% branches), `pnpm lint:scripts`, `pnpm format:check`, `node scripts/check-coverage-thresholds.cjs`, `node scripts/guard.cjs tree|history|dist`. No coverage threshold was changed.

## Fixed Issues

### CR-01: `.env.example` allowlist exempts real-shaped payment keys from the secret scan

**Files modified:** `scripts/guard-core.cjs`, `scripts/__tests__/guard-core.test.cjs`
**Commit:** 3c0ab2f
**Applied fix:** Removed the `.env.example` entry from `ALLOWLIST`. The committed placeholders have no digits, so they still pass (checked against the real file and by `guard tree`). New tests show that real-shaped public/private, events/integrity and AWS keys in `.env.example` are now reported, and that digit-free placeholders are not.

### WR-01: Any file with a NUL byte bypasses term and secret scanning (UTF-16 on Windows)

**Files modified:** `scripts/guard-core.cjs`, `scripts/guard.cjs`, `scripts/__tests__/guard-core.test.cjs`, `scripts/__tests__/guard-cli.test.cjs`
**Commit:** e6a2697
**Applied fix:**

- New `decodeText(buffer, file)` decodes UTF-16 LE/BE. It detects UTF-16 by BOM, or by NULs on one byte parity only that cover at least half the code units.
- It returns `null` (skip) only for known binary extensions (png, jpg, webp, avif, ico, fonts, pdf, zip, gz).
- Any other file containing a NUL byte is scanned with the NULs removed, so one stray NUL can no longer hide a term.
- The history patch log now uses `--text`. Added lines are scanned with NULs removed, and known-binary paths are skipped.
- No binary files are tracked in the tree or history today, so there is no false-positive risk on the current repo.

### WR-02: pre-push checks only branch names, so leaked content is published before CI rejects it

**Files modified:** `scripts/guard-core.cjs`, `scripts/guard.cjs`, `scripts/__tests__/guard-core.test.cjs`, `scripts/__tests__/guard-cli.test.cjs`
**Commit:** 1f9c489
**Applied fix:**

- `guard.cjs branch --stdin`, the existing pre-push hook command, now also runs the history checks (messages, identities, added lines, file names) over each pushed range.
- The range is `<remoteSha>..<localSha>`, or `<localSha> --not --remotes` for new refs or when the remote tip is not known locally (checked with `git cat-file -e`).
- The hook command was kept unchanged on purpose because the phase plan's verification greps for `guard.cjs branch --stdin`.
- New core helpers: `parsePrePushUpdates`, `branchNamesFromUpdates`, `isZeroSha`. History scanning was refactored into `scanCommits(ctx, revs)`.
- Checked locally against real git ranges for this branch, both as a new branch and against `origin/main`.

### WR-03: History scan misses file names from renames, empty or deleted-only files, and evil merges

**Files modified:** `scripts/guard-core.cjs`, `scripts/guard.cjs`, `scripts/__tests__/guard-core.test.cjs`, `scripts/__tests__/guard-cli.test.cjs`
**Commit:** c368d9b
**Applied fix:**

- **Name pass.** A separate `git log -z --name-only -M` pass, parsed by the new `parseNameLog`, scans every touched path: renames, empty files, binaries and deletions.
- **Merges.** Both the patch pass and the name pass use `--diff-merges=first-parent`, so merge resolutions are scanned.
- **Header parsing.** `addedLinesFromPatch` is now a state machine. File headers (`+++ b/...`) are read only between a `diff --git` line and the first `@@` hunk. Inside a hunk, every `+` line is content. A header-shaped added line can no longer relabel the lines after it into an allowlisted path, and the spoofed line itself is scanned. A regression test covers the `pnpm-lock.yaml` spoof.
- **Test fixtures.** They now use realistic `diff --git` / `@@` patches through an `addFile` helper.

### WR-04: Card contract accepts a PAN in `token`

**Files modified:** `packages/contracts/src/common.ts`, `packages/contracts/src/transaction.ts`, `packages/contracts/src/customer.ts`, `packages/contracts/src/delivery.ts`, `packages/contracts/src/contracts.test.ts`
**Commit:** 2008d9f
**Applied fix:**

- **Token schema.** New `CardTokenSchema`: 1-200 chars of `[A-Za-z0-9_-]`, refined to have no card-number-shaped run. `containsCardNumber` treats 13 or more digits, optionally split by single spaces or dashes, as a card number.
- **Accepted tokens.** Provider-style tokens such as `tok_<env>_<4 digits>_<alnum>`, dashed tokens, 12-digit runs and short numeric tokens still pass.
- **Rejected tokens.** 13, 16 and 19 digit PANs, dashed and spaced PANs, a PAN inside a token, other symbols and an empty value.
- **Free text.** The same refinement covers the customer and delivery free-text fields the review mentioned (`fullName`, `addressLine1/2`, `department`, `city`, `recipientName`) through a shared `freeText(min, max)` helper.
- **Tests.** PAN-shaped fixtures are built at runtime, so no PAN literal is in the tree. API tests still pass.

### WR-05: Coverage-config gate can be bypassed without lowering thresholds

**Files modified:** `scripts/check-coverage-thresholds.cjs`, `scripts/__tests__/check-coverage.test.cjs`
**Commit:** 4238df0
**Applied fix:**

- **`collectCoverageFrom` includes.** They must match `src/**/*.ts`, `src/**/*.tsx` or `src/**/*.{ts,tsx}`. A narrowed include is rejected.
- **`collectCoverageFrom` exclusions.** Only these are allowed: `*.d.ts`, `*.test.*`, `src/main.ts(x)`, `src/lambda.ts`, `src/config/env.ts`. A negation of all of src, of modules or of controllers fails.
- **`test:cov`.** It must be exactly `jest --coverage --ci`, optionally with `--passWithNoTests`. That rejects `--config`/`-c`, `--coverageThreshold`, `--collectCoverageFrom` and `--coverage=false`.
- **Root scripts.** `test:scripts` is pinned to its current exact command, and the scripts config may only exclude `jest.config.cjs`.
- **Workspaces.** Packages are now discovered from `pnpm-workspace.yaml`, so `infra` will be checked once it has a `package.json`. Unsupported globs fail closed.
- **Note for the infra phase.** The gate expects `src/**` sources and a `jest.config.cjs` in `infra` too. Plan the CDK app layout accordingly, or extend the gate deliberately.

### WR-06: Local dev web app can never reach the API

**Files modified:** `apps/web/vite.config.ts`, `apps/web/src/config/dev-proxy.ts` (new), `apps/web/src/config/dev-proxy.test.ts` (new), `README.md`
**Commit:** f66bde8
**Applied fix:** Chose the Vite proxy over a global `/api` prefix on the API, as the orchestrator preferred.

- **Why the proxy.** It keeps the API prefix-free, consistent with the current routes and the API Gateway layout. The browser stays same-origin, so no CORS config is needed. It changes only dev tooling.
- **Dev and preview.** `server.proxy` and `preview.proxy` forward `/api/*` to `http://localhost:3000` and strip the prefix.
- **Testable logic.** The proxy logic lives in `src/config/dev-proxy.ts` (`stripApiPrefix`, `devApiProxy`), so Jest tests and counts it toward coverage.
- **Smoke test.** With tsx on `:3000` and Vite on a test port, `GET /api/health` through Vite returned `{"status":"ok",...}`. Both servers were stopped afterwards.
- **README.** A note on the dev proxy was added.
- **Follow-up for the deploy phase.** CloudFront forwards `/api/health` to its origin as is. That phase must strip `/api`, for example with a CloudFront Function or the API Gateway mapping, or add the prefix on the API side.

### WR-07: `parseEnv` accepts protocol-relative URLs as "relative paths"

**Files modified:** `apps/web/src/config/parse-env.ts`, `apps/web/src/config/parse-env.test.ts`
**Commit:** da4a8b8
**Applied fix:**

- **Same-origin check.** A relative base must now match `^\/(?![/\\])`. `//host`, `//host/api`, `/\host` and `/\/host` are rejected.
- **`'/'` behavior.** `'/'` → `''` is kept on purpose: the API at the site root, so calls go to `/health`. It is documented in a comment and covered by a test.

### WR-08: Branch protection and pre-push both allow direct pushes to `main`

**Files modified:** `scripts/guard-core.cjs`, `scripts/guard.cjs`, `scripts/__tests__/guard-core.test.cjs`, `scripts/__tests__/guard-cli.test.cjs`, `README.md`
**Commit:** 33f5687
**Applied fix:**

- **Code side.** Pre-push (`branch --stdin`) now rejects any update whose remote ref is `refs/heads/main` (rule `PUSH_TO_MAIN`). The only exception is `GUARD_ALLOW_PUSH_MAIN=1`, exactly `1`, as a one-off escape hatch. Tests cover pushing to main, pushing from a feature branch onto main, the escape hatch, and a non-`1` value.
- **README.** It documents the block and the escape hatch.
- **Needs user decision (not changed).** The GitHub repository settings and branch protection were NOT modified. As documented, `enforce_admins: false` with `required_pull_request_reviews: null` still lets the repo owner push straight to `main` on the server, for example with `--no-verify` or from the web UI.
- **Recommendation.** Set `"enforce_admins": true` and `"required_pull_request_reviews": { "required_approving_review_count": 0 }`, so a PR is mandatory even with no reviewer. The README now states this as pending the repo owner's decision.

### WR-09: CI checkout persists the GITHUB_TOKEN while dependency and test code runs

**Files modified:** `.github/workflows/ci.yml`
**Commit:** ab85d9e
**Applied fix:** Added `persist-credentials: false` to both `actions/checkout` steps (`quality` and `guard`). The action pins (full SHA plus version comment) are unchanged. No later step needs the token.

## Process notes

- The agent worked directly on `fix/phase-01-review`, as the orchestrator instructed ("Stay on it"), instead of creating a separate worktree. A fresh worktree would have no `node_modules`, and the per-fix test runs needed the installed workspace. No recovery sentinel was created.
- Nothing was pushed. This report is not committed.

---

_Fixed: 2026-12-16T02:28:23Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
