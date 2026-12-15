---
phase: 1
slug: fundaciones-ci-y-contratos
status: planned
nyquist_compliant: true
wave_0_complete: false
created: 2026-12-15
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Jest 30.5.2 + @swc/jest 0.2.39 (api, web, contracts); Jest plain CJS + v8 coverage (scripts) |
| **Config file** | `apps/api/jest.config.cjs`, `apps/web/jest.config.cjs`, `packages/contracts/jest.config.cjs`, `scripts/jest.config.cjs` (none exist yet — Wave 0 installs) |
| **Quick run command** | `pnpm --filter <pkg> exec jest --ci` / `pnpm test:guard` (root alias of `pnpm test:scripts`, plan 01-01 Task 2) |
| **Full suite command** | `pnpm turbo run lint typecheck test:cov build && pnpm test:guard && node scripts/check-coverage-thresholds.cjs` |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** Run the package's quick jest command
- **After every plan wave (feature PR):** Run the full suite command; CI `quality` + `guard` green
- **Before `/gsd:verify-work`:** Full suite must be green on `main` after all 5 merges
- **Max feedback latency:** 30 seconds (quick run)

---

## Per-Task Verification Map

One row per task across the 5 plans (one wave per plan; plans run sequentially, one feature branch + PR each).

| Task ID | Plan | Wave | Requirement | Threat Ref | Automated Command | Status |
|---------|------|------|-------------|------------|-------------------|--------|
| 01-01-1 | 01 | 1 | FND-01, FND-02 (gate) | T-01-SC | human-check: `git log origin/main --oneline -- .planning/phases/01-fundaciones-ci-y-contratos/01-01-PLAN.md` (package-legitimacy approval) | ⬜ pending |
| 01-01-2 | 01 | 1 | FND-01, FND-02 | T-01-03 | `node -e "const p=require('./package.json');if(!/>=\s*24/.test(p.engines.node))process.exit(1)" && grep -q '^24' .nvmrc && pnpm test:scripts && pnpm lint:scripts && node scripts/check-coverage-thresholds.cjs && pnpm format:check` | ⬜ pending |
| 01-01-3 | 01 | 1 | FND-01, FND-02 | T-01-01, T-01-02, T-01-04, T-01-05 | `grep -q 'node-version-file: .nvmrc' .github/workflows/ci.yml && grep -q 'name: quality' .github/workflows/ci.yml && grep -q 'turbo run lint typecheck test:cov build' .github/workflows/ci.yml && gh pr checks feat/toolchain-ci` | ⬜ pending |
| 01-01-4 | 01 | 1 | FND-02 | T-01-SC | human-check + `gh run list --branch main --workflow ci --limit 1 --json conclusion -q '.[0].conclusion'` = success | ⬜ pending |
| 01-02-1 | 02 | 2 | FND-07 | T-01-07, T-01-08, T-01-09, T-01-13 | `pnpm test:scripts && pnpm lint:scripts && git check-ignore -q .guard-terms` | ⬜ pending |
| 01-02-2 | 02 | 2 | FND-07 | T-01-06, T-01-07, T-01-09 | `pnpm test:scripts && pnpm lint:scripts && pnpm format:check && node scripts/guard.cjs tree && grep -q 'guard.cjs branch --stdin' .husky/pre-push && grep -q 'name: guard' .github/workflows/ci.yml && grep -q 'fetch-depth: 0' .github/workflows/ci.yml` | ⬜ pending |
| 01-02-3 | 02 | 2 | FND-07 | T-01-08, T-01-10 | human-check + `git check-ignore .guard-terms && gh secret list` (contains FORBIDDEN_TERMS) | ⬜ pending |
| 01-02-4 | 02 | 2 | FND-07 | T-01-09, T-01-10 | `node scripts/guard.cjs tree --require-terms && node scripts/guard.cjs history --require-terms && gh pr checks feat/guards && gh api repos/{owner}/{repo}/branches/main/protection --jq '.required_status_checks.contexts'` | ⬜ pending |
| 01-02-5 | 02 | 2 | FND-07 | T-01-11 | human-check + `gh pr view feat/guards --json state -q .state` = MERGED | ⬜ pending |
| 01-03-1 | 03 | 3 | FND-02, FND-03 | T-01-15, T-01-17, T-01-18 | `pnpm --filter api test:cov && pnpm --filter api typecheck && pnpm --filter api exec eslint . && node scripts/check-coverage-thresholds.cjs` | ⬜ pending |
| 01-03-2 | 03 | 3 | FND-05 | T-01-18 | `pnpm --filter api exec jest --ci src/shared/domain && pnpm --filter api typecheck && pnpm --filter api test:cov` | ⬜ pending |
| 01-03-3 | 03 | 3 | FND-06, FND-02 | T-01-16, T-01-18 | `pnpm --filter api lint && node apps/api/scripts/lint-boundaries.check.mjs && node scripts/check-coverage-thresholds.cjs && gh pr checks feat/api-scaffold` (+ red-CI proof run URL in PR body) | ⬜ pending |
| 01-03-4 | 03 | 3 | FND-02, FND-03 | T-01-15 | human-check + `gh pr view feat/api-scaffold --json state -q .state` = MERGED | ⬜ pending |
| 01-04-1 | 04 | 4 | FND-03 | T-01-21, T-01-22 | `pnpm --filter web typecheck && pnpm --filter web exec eslint . && node -e "const c=require('./apps/web/jest.config.cjs');if(c.testEnvironment!=='jsdom'\|\|c.coverageThreshold.global.branches<80)process.exit(1)"` | ⬜ pending |
| 01-04-2 | 04 | 4 | FND-02, FND-03 | T-01-20, T-01-22, T-01-23 | `pnpm --filter web test:cov && pnpm --filter web build && node scripts/guard.cjs dist apps/web/dist && node scripts/check-coverage-thresholds.cjs` | ⬜ pending |
| 01-04-3 | 04 | 4 | FND-07 | T-01-19 | `grep -q 'guard.cjs dist apps/web/dist --require-terms' .github/workflows/ci.yml && gh pr checks feat/web-scaffold` | ⬜ pending |
| 01-04-4 | 04 | 4 | FND-02, FND-03 | T-01-21 | human-check + `gh pr view feat/web-scaffold --json state -q .state` = MERGED | ⬜ pending |
| 01-05-1 | 05 | 5 | FND-04 | T-01-24, T-01-25, T-01-26 | `pnpm --filter @checkout/contracts test:cov && pnpm --filter @checkout/contracts typecheck && pnpm --filter @checkout/contracts lint && node scripts/check-coverage-thresholds.cjs` | ⬜ pending |
| 01-05-2 | 05 | 5 | FND-04 | T-01-27, T-01-28 | `pnpm --filter api exec jest --ci -t "contracts" && pnpm --filter web exec jest --ci -t "contracts" && pnpm turbo run typecheck test:cov && pnpm --filter web build && pnpm --filter api lint` | ⬜ pending |
| 01-05-3 | 05 | 5 | FND-04 | T-01-SC | `node scripts/check-coverage-thresholds.cjs && pnpm turbo run lint typecheck test:cov build && gh pr checks feat/contracts` | ⬜ pending |
| 01-05-4 | 05 | 5 | FND-04 | T-01-SC | human-check + `gh pr view feat/contracts --json state -q .state` = MERGED | ⬜ pending |

Requirement → command baseline (phase gate):

| Requirement | Behavior | Test Type | Automated Command |
|-------------|----------|-----------|-------------------|
| FND-01 | engines >=24, .nvmrc 24, workflow uses `.nvmrc` (Lambda runtime `NODEJS_24_X` verified in Phase 3, ROADMAP Phase 3 criterion 6) | static | `node -e "const p=require('./package.json');if(!/>=24/.test(p.engines.node))process.exit(1)" && grep -q '^24' .nvmrc && grep -q 'node-version-file: .nvmrc' .github/workflows/ci.yml` |
| FND-02 | CI runs lint/typecheck/test:cov/build; fails below 80 | integration | `node scripts/check-coverage-thresholds.cjs` + negative tests in `check-coverage.test.cjs` + red-CI proof (01-03 Task 3) |
| FND-03 | api and web each run a real test | unit/integration | `pnpm --filter api test:cov`, `pnpm --filter web test:cov` |
| FND-04 | web and api consume contracts | unit + typecheck + build | `pnpm --filter api exec jest --ci -t contracts`, `pnpm --filter web exec jest --ci -t contracts`, `pnpm turbo run typecheck`, `pnpm --filter web build` |
| FND-05 | Result/AsyncResult/VOs behave | unit | `pnpm --filter api exec jest --ci src/shared/domain` |
| FND-06 | boundary rules fire | static + script | `pnpm --filter api lint` (incl. `node scripts/lint-boundaries.check.mjs`) |
| FND-07 | guard rejects term/secret in staged, msg, branch, tree, log, dist | unit + CLI e2e | `pnpm test:guard` |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each item is planned (ticked = a plan task creates it; files appear when that task executes).

- [x] `scripts/check-coverage-thresholds.cjs` + test — FND-02 (01-01 Task 2)
- [x] `scripts/guard.cjs`, `scripts/guard-core.cjs`, `scripts/__tests__/*`, `scripts/jest.config.cjs` — FND-07 (01-01 Task 2, 01-02 Tasks 1-2)
- [x] `apps/api` Jest config + health test — FND-03 (01-03 Task 1)
- [x] `apps/web` Jest config + `test/setup.ts`, `env.mock.ts`, `file.mock.cjs` — FND-03 (01-04 Task 1)
- [x] `packages/contracts` package + Jest config — FND-04, D-17 (01-05 Task 1)
- [x] Framework install per feature (see RESEARCH.md Installation) — gated by 01-01 Task 1 package-legitimacy checkpoint

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Hook rejects a staged file with a synthetic forbidden term | FND-07 | Needs a real git commit through Husky | 01-02 Task 4 step 2: stage a file with a synthetic string, `FORBIDDEN_TERMS=<synthetic> git commit` must fail with redacted output; result recorded in 01-02-SUMMARY |
| CI goes red below 80% | FND-02 | Proof needs a real PR run | 01-03 Task 3: throwaway draft PR from `test/coverage-red-proof` adds an untested module (thresholds untouched), `quality` fails, run URL recorded in the `feat/api-scaffold` PR description, proof PR closed and branch deleted |
| `FORBIDDEN_TERMS` Actions secret exists and branch protection applied | FND-02, FND-07 | Repo settings, user-confirmed | 01-02 Tasks 3-4: `gh secret list` shows `FORBIDDEN_TERMS`; `gh api repos/{owner}/{repo}/branches/main/protection` lists `guard`, `quality` |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (checkpoint tasks use `<human-check>` with gh/git acceptance commands)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags (`gh pr checks --watch` is a CI wait, not a test watch mode; jest always runs with `--ci`)
- [x] Feedback latency < 30s (quick run per package)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** planned (pending execution)
