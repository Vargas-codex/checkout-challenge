---
phase: 01-fundaciones-ci-y-contratos
plan: 03
subsystem: api
tags: [nestjs, jest, swc, result, hexagonal, eslint]
requires: [01-02]
provides:
  - apps/api package (Nest 12, GET /health, Jest 30 + @swc/jest, 80% threshold)
  - Result/AsyncResult kernel and Money/Email/Quantity in apps/api/src/shared/domain
  - Hexagonal layer lint rules with a self-test script
affects: [01-04, 01-05]
key-files:
  created:
    - apps/api/package.json
    - apps/api/tsconfig.json
    - apps/api/jest.config.cjs
    - apps/api/eslint.config.mjs
    - apps/api/scripts/lint-boundaries.check.mjs
    - apps/api/src/app.module.ts
    - apps/api/src/create-app.ts
    - apps/api/src/main.ts
    - apps/api/src/app.e2e.test.ts
    - apps/api/src/shared/domain/ (result, async-result, assert-never, money, email, quantity, index and 4 test files)
    - apps/api/src/shared/application/ports/clock.port.ts
    - apps/api/src/shared/infrastructure/system-clock.ts
    - apps/api/src/shared/infrastructure/http/health.controller.ts
  modified: [pnpm-lock.yaml]
key-decisions:
  - "Jest swc uses decoratorMetadata:false so a missing @Inject fails in tests, like the esbuild bundle"
  - "main.ts uses top-level await (package is type:module); createApp is a plain function returning the Nest promise"
  - "ok()/err() return Result & Ok/Err so literals keep narrow types while Result stays the public union"
requirements-completed: [FND-02, FND-03, FND-05, FND-06]
status: complete pending human merge (task 4, PR 5)
---

# Phase 1 Plan 03: API scaffold Summary

NestJS 12 API on Jest 30 + @swc/jest with the real AppModule booted over supertest, a Result/AsyncResult kernel with Money/Email/Quantity value objects, and ESLint layer rules proven by a self-test and a real temporary violation. Tasks 1-3 are done; Task 4 (human merge of PR 5) remains.

## Commits (branch feat/api-scaffold)

| Task | Commit  | Message                                                              |
| ---- | ------- | -------------------------------------------------------------------- |
| 1    | 4566970 | feat(api): scaffold nest 12 app with health endpoint and jest        |
| 2    | 7d3d18a | test(api): add result and value object specs (RED)                   |
| 2    | 8042364 | feat(api): add result kernel and money email quantity value objects  |
| 3    | d304be6 | build(api): enforce hexagonal import boundaries with eslint    |
| 3    | bec93ae | refactor(api): address static analysis findings                      |

## Coverage (apps/api, threshold 80 on all four metrics)

```
Statements   : 98.42% ( 125/127 )
Branches     : 100% ( 45/45 )
Functions    : 100% ( 52/52 )
Lines        : 98.19% ( 109/111 )
```

31 tests across 5 suites. `check-coverage-thresholds.cjs` reports 1 package checked.

## pnpm ignored-build-scripts notice

`Ignored build scripts: @parcel/watcher@2.6.0, @swc/core@1.16.31, esbuild@0.28.2.` @swc/core loads its prebuilt native binary without running scripts, so no `onlyBuiltDependencies` entry was needed (T-01-SC). esbuild is pulled in transitively by tsx and works the same way.

## Red-CI proof (FND-02)

Throwaway draft PR 6 added an untested `coverage-probe.ts`; locally and in CI `quality` failed with statements 77.63% and branches 60% (minimum 80), thresholds untouched. Failing run: https://github.com/Vargas-codex/checkout-challenge/actions/runs/49688854868. PR 6 was closed unmerged and its branch deleted; the probe never reached feat/api-scaffold. URL recorded in PR 5 description.

## Layer rule proof

`lint-boundaries.check.mjs` runs 11 cases (9 must-fail, 2 must-pass). A real `@nestjs/common` import added to `money.ts` made `pnpm --filter api lint` fail; it was reverted before committing.

## Deviations from Plan

None in scope. Notes:

1. [Rule 1 - Bug] The first `result.types.test.ts` executed type-erroring calls at runtime (`x.toUpperCase()`); the expect-error lines now reference the property without calling it so tsc still rejects them and Jest does not throw.
2. [Static analysis] SonarCloud flagged `String.raw` in jest.config.cjs, a no-await async `createApp`, and `main.ts` bootstrap (prefer top-level await). All fixed properly, no NOSONAR. Final PR 5 state: 0 open issues, quality gate OK.

## Known Stubs

None.

## Threat Flags

None. `/health` returns only static status and server time.

## Pending

Task 4 (checkpoint:human-action): user reviews and merges PR 5, then confirms main CI is green.
