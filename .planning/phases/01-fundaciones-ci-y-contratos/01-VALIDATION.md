---
phase: 1
slug: fundaciones-ci-y-contratos
status: draft
nyquist_compliant: false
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
| **Quick run command** | `pnpm --filter <pkg> exec jest --ci` / `pnpm test:guard` |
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

Filled by the planner/executor per task. Requirement → command baseline:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| FND-01 | engines >=24, .nvmrc 24, workflow uses `.nvmrc` | static | `node -e "const p=require('./package.json');if(!/>=24/.test(p.engines.node))process.exit(1)" && grep -q '^24' .nvmrc && grep -q 'node-version-file: .nvmrc' .github/workflows/ci.yml` | ❌ W0 (F1) | ⬜ pending |
| FND-02 | CI runs lint/typecheck/test:cov/build; fails below 80 | integration | `node scripts/check-coverage-thresholds.cjs` + negative test in `check-coverage.test.cjs` | ❌ W0 (F1) | ⬜ pending |
| FND-03 | api and web each run a real test | unit/integration | `pnpm --filter api test:cov`, `pnpm --filter web test:cov` | ❌ W0 (F3, F4) | ⬜ pending |
| FND-04 | web and api consume contracts | unit + typecheck + build | `pnpm --filter api exec jest --ci -t contracts`, `pnpm --filter web exec jest --ci -t contracts`, `pnpm turbo run typecheck`, `pnpm --filter web build` | ❌ W0 (F5) | ⬜ pending |
| FND-05 | Result/AsyncResult/VOs behave | unit | `pnpm --filter api exec jest --ci src/shared/domain` | ❌ W0 (F3) | ⬜ pending |
| FND-06 | boundary rules fire | static + script | `pnpm --filter api lint` (incl. `node scripts/lint-boundaries.check.mjs`) | ❌ W0 (F3) | ⬜ pending |
| FND-07 | guard rejects term/secret in staged, msg, branch, tree, log, dist | unit + CLI e2e | `pnpm test:guard` | ❌ W0 (F2) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `scripts/check-coverage-thresholds.cjs` + test — FND-02
- [ ] `scripts/guard.cjs`, `scripts/guard-core.cjs`, `scripts/__tests__/*`, `scripts/jest.config.cjs` — FND-07
- [ ] `apps/api` Jest config + health test — FND-03
- [ ] `apps/web` Jest config + `test/setup.ts`, `env.mock.ts`, `file.mock.cjs` — FND-03
- [ ] `packages/contracts` package + Jest config — FND-04, D-17
- [ ] Framework install per feature (see RESEARCH.md Installation)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Hook rejects a staged file with a synthetic forbidden term | FND-07 | Needs local `.guard-terms` (never versioned) | Add a synthetic term to `.guard-terms`, stage a file containing it, `git commit` must fail with redacted output |
| CI goes red below 80% | FND-02 | Proof needs a real PR run | Record one deliberate red run (temp branch) in the PR description |
| `FORBIDDEN_TERMS` Actions secret exists and branch protection applied | FND-02, FND-07 | Repo settings, user-confirmed | `gh secret list` shows `FORBIDDEN_TERMS`; `gh api repos/{owner}/{repo}/branches/main/protection` lists `guard`, `quality` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
