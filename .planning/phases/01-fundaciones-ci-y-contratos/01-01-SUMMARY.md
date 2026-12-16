---
phase: 01-fundaciones-ci-y-contratos
plan: 01
subsystem: infra
tags: [node24, jest, github-actions, coverage-gate, eslint]
requires: []
provides:
  - Node 24 alignment (engines, .nvmrc, CI reads .nvmrc)
  - scripts/check-coverage-thresholds.cjs (D-13 coverage-config gate) with Jest tests
  - ci workflow with the `quality` job
  - PR template
affects: [01-02, 01-03, 01-04, 01-05]
tech-stack:
  added: ["jest@30.5.2", "globals@17.15.0", "@types/node@^24 (24.19.5)"]
  patterns: ["CommonJS repo scripts tested by root Jest (v8 coverage, threshold 80)"]
key-files:
  created:
    - scripts/check-coverage-thresholds.cjs
    - scripts/jest.config.cjs
    - scripts/__tests__/check-coverage.test.cjs
    - .github/workflows/ci.yml
    - .github/pull_request_template.md
  modified: [package.json, pnpm-lock.yaml, eslint.config.mjs]
key-decisions:
  - "guard job and branch protection deferred to plan 02 (D-16)"
requirements-completed: [FND-01, FND-02]
duration: 20min
completed: 2026-12-15
---

# Phase 1 Plan 01: Toolchain and CI base Summary

Node 24 alignment, a tested coverage-config checker that rejects missing or lowered thresholds, and a `quality` CI job running format, scripts lint/tests and Turbo lint/typecheck/test:cov/build.

## Package-legitimacy approval (Task 1)

Planning branch merged to main via PR #2. The orchestrator verified all 31 packages of the Phase 1 manifest on the npm registry (versions exist, official repositories). The user approved proceeding on 2026-12-15 (replied "merge"). This is the Phase 1 package-legitimacy approval covering plans 01, 03, 04 and 05.

## Commits (branch feat/toolchain-ci)

- a285d46 build: require node 24 and add root jest
- 9b164a6 ci: add coverage threshold checker
- ci: add quality workflow and pull request template

PR: https://github.com/Vargas-codex/checkout-challenge/pull/3

## Verification

- `pnpm test:scripts`: 17 tests pass; coverage Statements 95.68, Branches 96.82, Functions 80, Lines 95.68
- `pnpm lint:scripts`, `pnpm format:check`, checker: all pass; `.mjs` probe lints clean
- Turbo ran 0 tasks (no packages yet)
- PR check `quality`: pass (34s)

## pnpm notice

Ignored build scripts: `@parcel/watcher@2.6.0` (transitive; not approved, not needed).

## FND-01 note

Lambda runtime alignment verified in Phase 3 (`Runtime.NODEJS_24_X`). This plan closes the local and CI parts.

## Deviations from Plan

None. Added one extra test and a `delete` instead of an unused destructured variable to satisfy lint.

## Issues

- A SonarCloud Code Analysis check (external GitHub app, not part of the plan) reports `fail` on PR #3. It is not a required check; flagged for the user.
- Task 4 (human merge of PR #3) is pending.

## Self-Check: PASSED
