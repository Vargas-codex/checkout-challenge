---
phase: 01-fundaciones-ci-y-contratos
plan: 02
subsystem: infra
tags: [guard, husky, ci, secrets, confidentiality]
requires: [01-01]
provides:
  - scripts/guard-core.cjs (pure rules) and scripts/guard.cjs (CLI) with Jest tests
  - Husky hooks pre-commit, commit-msg, pre-push calling the guard
  - ci workflow job `guard` and dist scan step in `quality`
affects: [01-03, 01-04, 01-05]
key-files:
  created:
    - scripts/guard-core.cjs
    - scripts/guard.cjs
    - scripts/__tests__/guard-core.test.cjs
    - scripts/__tests__/guard-cli.test.cjs
    - .husky/pre-push
  modified: [.gitignore, .husky/pre-commit, .husky/commit-msg, .github/workflows/ci.yml, README.md]
key-decisions:
  - "Guard is CommonJS (.cjs), secret name FORBIDDEN_TERMS, local file .guard-terms"
  - "Guard job skips pnpm install and cache (D-14 deviation): the guard has no dependencies"
  - "HEX_LONG exempts exactly 40 lowercase hex runs (git SHA-1) in .md files and commit/PR text (gitShaExempt option)"
  - "Exact-path HEX_LONG allowlist added for .github/workflows/ci.yml (full-SHA action pins are required by CI policy)"
requirements-completed: [FND-07]
status: complete pending human merge (task 5)
---

# Phase 1 Plan 02: Guards Summary

Zero-dependency Node guard for forbidden terms and secrets, wired into three Husky hooks and a CI `guard` job. Tasks 1-4 are done; Task 5 (human merge of PR #4) remains.

## Commits (branch feat/guards)

| Task | Commit  | Message                                                                  |
| ---- | ------- | ------------------------------------------------------------------------ |
| 1    | 336fc19 | feat(guard): add zero-dependency guard rules for forbidden terms and secrets |
| 2    | 5a48694 | feat(guard): add guard cli and git hooks                                 |
| 2    | 42c25c5 | ci: add guard job and dist secret scan                                   |

## Verification so far

- `pnpm test:scripts`: 66 tests pass; coverage statements 96.68, branches 96.31, functions 93.18, lines 96.68 (threshold 80).
- `pnpm lint:scripts`, `pnpm format:check` clean.
- `node scripts/guard.cjs tree` exits 0 (warning, no terms locally); `dist` with a missing dir exits 2; `tree --require-terms` without terms exits 2.
- The new hooks already ran on these commits (staged and commit-msg modes).

## Deviations from Plan

1. [Rule 3 - Blocking] `node scripts/guard.cjs tree` flagged the three pinned action SHAs in `.github/workflows/ci.yml` as HEX_LONG. Added an exact-path HEX_LONG allowlist entry with a justification comment and a test (the plan allows this).
2. D-14 wording: the `guard` job does not install pnpm or cache (no dependencies), as the plan prescribes.

## Task 3 and 4 results

- Task 3 (user): `.guard-terms` created (git-ignored, 3 terms), Actions secret `FORBIDDEN_TERMS` set, enforce_admins=false approved.
- `guard.cjs tree --require-terms` with the real terms: exit 0. `guard.cjs history --require-terms`: exit 0 (no hits).
- Hook proof: staged file with a synthetic term and `FORBIDDEN_TERMS` set, `git commit` exited 1; file unstaged and removed.
- PR: https://github.com/Vargas-codex/checkout-challenge/pull/4. Checks `guard` (pass, 4s) and `quality` (pass, 18s). No SonarCloud check was reported on the PR.
- Branch protection on main applied and read back: required checks guard + quality, strict true, enforce_admins false, no required reviews, no restrictions, force pushes false, deletions false.

## SonarCloud findings

The first PR run failed the quality gate (new_security_rating, VULNERABILITY S4036: spawning `git` through PATH). Fixed without NOSONAR: `resolveGit()` in `scripts/guard.cjs` resolves git to an absolute path from fixed system directories only (covered by tests with injected `exists`, 69 tests, coverage about 97%). Also fixed S7778, S7754, S6582, S7780, S7781, S6660. Commits: 8500918 (first pass), then two refactor(guard) commits. Known limit: git installed outside the fixed directories makes the guard exit 2 with a clear error.

## Pending

- Task 5 (user): merge PR #4.
