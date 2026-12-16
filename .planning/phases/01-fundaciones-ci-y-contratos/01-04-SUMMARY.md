---
phase: 01-fundaciones-ci-y-contratos
plan: 04
subsystem: web
tags: [react, vite, redux-toolkit, jest, jsdom, swc]
requires: [01-03]
provides:
  - apps/web package (React 19, Vite 8, Redux Toolkit, Jest 30 + @swc/jest jsdom, 80% threshold)
  - makeStore with typed RootState/AppDispatch and app slice (no domain slices yet)
  - import.meta.env isolated in src/config/env.ts with pure tested parse-env.ts
  - CI dist scan requires apps/web/dist
affects: [01-05]
key-files:
  created:
    - apps/web/package.json
    - apps/web/tsconfig.json
    - apps/web/vite.config.ts
    - apps/web/index.html
    - apps/web/eslint.config.mjs
    - apps/web/jest.config.cjs
    - apps/web/test/ (setup, env.mock, file.mock)
    - apps/web/src/ (main.tsx, App.tsx, App.test.tsx, config/, store/, styles/tokens.css)
  modified: [pnpm-lock.yaml, .github/workflows/ci.yml]
key-decisions:
  - "RootState derives from combineReducers so preloadedState typing works with configureStore"
  - "Jest regexes written with String.raw, matching the api config"
requirements-completed: [FND-02, FND-03, FND-07]
status: complete pending human merge (task 4, PR 7)
---

# Phase 1 Plan 04: Web scaffold Summary

React 19 + Vite 8 + Redux Toolkit app on Jest 30 + @swc/jest (jsdom) with an RTL test rendering App inside the store Provider, env reading isolated to one file, and the CI dist scan pinned to `apps/web/dist`. Tasks 1-3 done; Task 4 (human merge of PR 7) remains.

## Commits (branch feat/web-scaffold)
- build(web): scaffold vite react app with jest jsdom
- feat(web): add app shell, redux store and env config
- ci: scan web build output explicitly

## Coverage (web, text-summary)
Statements 100% (38/38), Branches 100% (13/13), Functions 100% (7/7), Lines 100% (33/33). Threshold 80 on all four metrics. Excluded only: src/main.tsx and src/config/env.ts.

## Dist scan
`node scripts/guard.cjs dist apps/web/dist` passes on the real bundle. No false positives, so no calibration of scripts/guard-core.cjs was needed.

## pnpm ignored build scripts
Ignored build scripts: @parcel/watcher@2.6.0, @swc/core@1.16.31, esbuild@0.28.2 (unchanged; test and build work without them).

## PR quality
PR 7: guard, quality and SonarCloud Code Analysis green; Sonar issues 0, quality gate OK.

## Deviations from Plan
**[Rule 1 - Bug] store typing:** the plan's `reducer: { app }` map with `Partial<RootState>` preloadedState failed tsc; switched to `combineReducers` and `RootState = ReturnType<typeof rootReducer>`. Same public exports.

## Known Stubs
None.

## Self-Check: PASSED
