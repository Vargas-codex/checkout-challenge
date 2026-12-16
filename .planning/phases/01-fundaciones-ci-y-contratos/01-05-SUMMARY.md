---
phase: 01-fundaciones-ci-y-contratos
plan: 05
subsystem: contracts
tags: [zod, contracts, jit-package, jest, swc]
requires: [01-03, 01-04]
provides:
  - "@checkout/contracts: Zod 4 schemas and inferred types (health, product, customer, delivery, transaction, status enum, error codes/envelope)"
  - api health controller typed with HealthResponse; web fetchHealth/parseApiError/checkApiHealth thunk
affects: [phase-2, phase-3, phase-4]
key-files:
  created:
    - packages/contracts/ (package.json, tsconfig.json, jest.config.cjs, eslint.config.mjs, src/*)
    - apps/api/src/shared/infrastructure/http/contracts.test.ts
    - apps/web/src/api/ (health.ts, parse-api-error.ts, api.test.ts)
  modified:
    - apps/api/src/shared/infrastructure/http/health.controller.ts
    - apps/api/src/app.e2e.test.ts
    - apps/web/src/store/ (app-slice.ts, store.ts, store.test.ts)
    - apps/web/src/App.tsx, App.test.tsx
    - pnpm-lock.yaml
key-decisions:
  - "A2 variant shipped: primary (type: module, .js specifiers in contracts). vite build, Jest node and jsdom, tsc NodeNext and bundler all resolve it; no fallback needed."
  - "Request schemas strict; card accepts only token, brand, last4 (PAN/CVC/expiry keys rejected)."
  - "web RootState stays ReturnType of combineReducers; makeStore(preloadedState, deps) injects fetch and apiBaseUrl through the thunk extra argument."
requirements-completed: [FND-04]
status: complete pending human merge (task 4, PR 8)
---

# Phase 1 Plan 05: Shared contracts Summary

`@checkout/contracts` (just-in-time TS-source package, zod 4.6.7) now holds the shared HTTP shapes and is consumed by api (infrastructure only, domain and application still barred by lint) and web (health response parsing and error-envelope fallback in a Redux thunk). Tasks 1-3 done; Task 4 (human merge of PR 8) remains.

## Commits (branch feat/contracts)
- feat(contracts): add shared zod schemas for api and web
- feat(api): type health response with shared contracts
- feat(web): consume shared contracts for health and api errors

## Coverage

| Package | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| apps/api | 98.42% | 100% | 100% | 98.19% |
| apps/web | 100% | 100% | 100% | 100% |
| packages/contracts | 95.89% | 100% | 100% | 100% |

Threshold 80 on all four metrics in each package; `check-coverage-thresholds.cjs` reports 3 packages checked.

## pnpm ignored build scripts
Ignored build scripts: @parcel/watcher@2.6.0, @swc/core@1.16.31, esbuild@0.28.2 (unchanged; test and build work without them).

## Deviations from Plan
None of substance. Web store test casts the fake fetch to `typeof fetch` to satisfy TS overloads.

## PR quality
PR 8: guard, quality and SonarCloud Code Analysis green; Sonar issues 0, quality gate OK.

## Self-Check: PASSED
