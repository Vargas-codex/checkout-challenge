# Phase 1: Fundaciones, CI y contratos - Research

**Researched:** 2026-12-15
**Domain:** Monorepo foundations (pnpm + Turbo), GitHub Actions CI gates, Jest 30 + @swc/jest recipes, Zod contracts as a just-in-time package, hexagonal lint rules, Node-only brand/secret guard
**Confidence:** HIGH (core recipes were executed in this session or in the STACK lab); MEDIUM for the `dist/` secret-pattern false-positive rate and the Vite side of contracts consumption

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Kernel (Result y value objects)**
- **D-01:** `Result`/`AsyncResult` viven **solo en la api**: `apps/api/src/shared/domain/`. No hay paquete `kernel` compartido; el front no usa ROP (el bonus ROP es del back; RTK maneja errores en thunks).
- **D-02:** `Money`, `Email` y `Quantity` son value objects del **dominio de la api**. El front valida forma con los esquemas Zod de `contracts`; las invariantes de dominio solo viven en el back (separación de ARCHITECTURE.md).
- **D-03:** Errores de dominio como **uniones discriminadas** de objetos planos (`{ kind: 'QuantityOutOfRange', min, max }`), sin clases ni `instanceof`; se mapean después con un `switch` exhaustivo (el mapper HTTP es de la fase 3).
- Forma de `Result`/`AsyncResult` ya definida en `.planning/research/ARCHITECTURE.md` (Ok/Err, map, flatMap, mapErr, tap, match; `AsyncResult` PromiseLike con `recover`). `Money` en centavos enteros seguros, moneda `COP`.

**Guards de nombres prohibidos y secretos**
- **D-04:** Los términos prohibidos (nombre de la pasarela **y** de la empresa evaluadora) **no se versionan** en ninguna forma: en CI vienen de un secret de GitHub Actions (p. ej. `FORBIDDEN_TERMS`); en local, de un archivo ignorado por git (p. ej. `.guard-terms`, agregado a `.gitignore`). El patrón ofuscado actual de `.husky/pre-commit` **se elimina del árbol**.
- **D-05:** El historial existente **no se reescribe** (el repo ya es público; el patrón ofuscado no es el nombre literal). Solo se quita del árbol.
- **D-06:** Si falta el archivo local de términos, el guard local **avisa y continúa** (sigue corriendo las reglas de secretos). CI, que siempre tiene el secret, es la barrera real.
- **D-07:** Herramienta: **script propio en Node sin dependencias** (p. ej. `scripts/guard.mjs`), una sola fuente de reglas, multiplataforma (Windows/Git Bash y Linux), testeable con Jest. No se usa gitleaks ni greps de shell.
- **D-08:** Puntos de ejecución del guard: pre-commit (contenido y nombres staged), commit-msg (mensaje), **pre-push** (nombre de rama: términos prohibidos y convención `feat|fix|docs|chore|...`/`<slug>`), y CI (árbol completo, `git log --all` incluyendo mensajes, `github.head_ref`, título del PR, y búsqueda de patrones de secretos en `dist/` tras el build).
- **D-09:** Reglas de secretos: prefijos de llaves del sandbox de la pasarela (privada, pública, integridad, eventos) definidos de forma genérica, host del sandbox, hex largos; con allowlist explícita para `.env.example` (solo nombres/placeholders) y lockfile si hace falta.

**Corte en features y scaffold**
- **D-10:** La fase 1 se parte en **5 features**, cada una rama `feat/<feature>` + PR a `main`, mergeada antes de la siguiente, en este **orden**:
  1. **toolchain + CI base**: `engines >=24`, `.nvmrc` (ya existe con 24), `@types/node@^24`, workflow de GitHub Actions, protección de rama.
  2. **guards**: script Node + hooks (pre-commit, commit-msg, pre-push) + job `guard` en CI + secret de Actions.
  3. **api**: scaffold Nest mínimo + Jest (receta allowlist ESM de STACK.md) + kernel `Result`/`AsyncResult` + `Money`/`Email`/`Quantity` + reglas ESLint de capas.
  4. **web**: scaffold Vite + React + store Redux vacío + Jest jsdom.
  5. **contracts**: `packages/contracts` con esquemas Zod, consumido y probado desde web y api.
- **D-11:** Scaffold de **api**: `AppModule`, un `createApp(options)` testeable, `main.ts` (entrada local con tsx, excluida de cobertura) y `GET /health` probado con supertest. Valida desde ya Nest 12 + Jest ESM y la regla de `@Inject` explícito. Sin lógica de negocio ni `lambda.ts` (llega en fase 3).
- **D-12:** Scaffold de **web**: `main.tsx`, `App`, `configureStore` (sin slices de dominio aún), `src/config/env.ts` (único lector de `import.meta.env`, mapeado a stub en Jest y excluido de cobertura), `tokens.css` base, y un test de RTL que renderiza `App` con el store.
- **D-13:** "Umbral desde el primer PR": `coverageThreshold` de 80 en statements/branches/functions/lines vive en el `jest.config` de **cada** paquete desde su primer commit. El CI corre `test:cov` de lo que exista y además tiene un paso que **falla si `apps/web` o `apps/api` existen sin umbral o con umbral < 80**.

**CI**
- **D-14:** Un workflow con **dos jobs paralelos**: `guard` (términos y secretos sobre árbol, `git log --all`, rama y título del PR) y `quality` (Turbo: lint, typecheck, test:cov, build, y luego búsqueda de secretos en `dist/`). Ambos en Node 24 con caché de pnpm.
- **D-15:** Triggers: `pull_request` y `push` a `main` (main revalidado tras merge; fuente de las cifras de cobertura del README).
- **D-16:** **Protección de rama** en `main` exigiendo los checks `guard` y `quality`; se aplica con `gh api` (proponer el comando y que el usuario lo confirme antes de ejecutarlo) y se documenta.
- **D-17:** `packages/contracts` tiene **sus propios tests y umbral de 80** (misma receta swc): casos válidos/inválidos de entrega, sobre de error, enum de estados.

### Claude's Discretion
- Nombres exactos de archivos de script, del secret de Actions y del archivo local de términos.
- Plugin de capas: `eslint-plugin-boundaries` vs `no-restricted-imports` (lo que funcione limpio con ESLint 10 flat config).
- Contenido inicial exacto de `contracts` (al menos lo que pide FND-04: requests, responses, enum de estados, códigos de error, sobre de error, esquema de entrega) y helpers extra de `Result` (`all`, `fromThrowable`).
- Dónde viven los tests del guard (workspace `scripts`/`tools` o raíz) y si entran en algún umbral.
- Texto de la PR template y convención exacta del regex de nombres de rama.

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| FND-01 | Node 24 en `engines`, `.nvmrc`, CI y runtime Lambda alineados | Bump `engines` to `>=24`, `@types/node@^24`, `node-version-file: .nvmrc` in Actions (Section "CI workflow"). `.nvmrc` already `24`. |
| FND-02 | CI corre lint, typecheck, test+cobertura y build; falla si una métrica <80% en web/api | Workflow below; threshold lives in each `jest.config.cjs`; `scripts/check-coverage-thresholds.cjs` fails if config missing or <80; Jest itself exits 1 below threshold (lab-verified). Turbo with 0 packages exits 0 (verified), so the F1 PR is green with no apps. |
| FND-03 | Jest + @swc/jest en web (jsdom) y api (node), 1 test real cada uno | Exact configs below (api allowlist ESM; web jsdom + env stub + asset mocks). |
| FND-04 | `packages/contracts` con esquemas Zod consumidos por web y api | JIT package pattern; tsc under NodeNext (api) and bundler (web) and Jest (node and jsdom) all verified in a scratch lab this session. |
| FND-05 | `Result`/`AsyncResult` + `Money`, `Email`, `Quantity` con tests | Shape from ARCHITECTURE.md; plain-object discriminated errors (D-03); test patterns below. |
| FND-06 | ESLint: domain no importa Nest/AWS/Zod/contracts; application no importa infrastructure | Native `no-restricted-imports` with `patterns` per-layer `files` blocks; lab-verified on ESLint 10. |
| FND-07 | Guard de marca y secretos en pre-commit, commit-msg, rama, CI (árbol, log) y `dist/` | `scripts/guard.cjs` design, modes and CI steps below. |
</phase_requirements>

## Summary

The phase is pure tooling and a thin scaffold, so the risk is in wiring, not in libraries. Everything needed was either executed in this session or already lab-verified in STACK.md: Turbo with zero workspaces exits 0 (so the very first PR with only the workflow is green); `no-restricted-imports` with per-layer `files` blocks works on ESLint 10 and also flags `import type`; a `.cjs` Node script tested by Jest needs no transform when `coverageProvider: 'v8'` is used and Jest exits 1 when any of the 4 metrics is below 80; a just-in-time `@checkout/contracts` (exports -> `src/index.ts`, Zod 4) typechecks under TS 6 with api `NodeNext` and web `bundler`, and runs under Jest in both `node` and `jsdom` environments.

Three recommendations deviate from the "obvious" reading of CONTEXT.md and are flagged for the planner: (1) write the guard as **CommonJS `.cjs`** (not `.mjs`) so Jest can load it with no transform and no `--experimental-vm-modules`; (2) use **native `no-restricted-imports`**, not `eslint-plugin-boundaries` (zero dependencies, nothing to break on ESLint 10; the plugin does declare `eslint >=6` so it would also work, but it adds a settings DSL for no gain here); (3) the guard job needs **no `pnpm install`** (zero-dep script), while the guard's own unit tests run in the `quality` job.

**Primary recommendation:** Build features in D-10 order; make `quality` the only required check until feature 2 merges, then add `guard`, and apply branch protection (after user confirmation) once both jobs exist and have run green once.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Coverage gate (80%) | Build/CI (Jest config + CI step) | Per-package `jest.config.cjs` | Threshold lives with the code; CI re-verifies the config was not lowered |
| Brand/secret guard | Local git hooks + CI | Node script in repo root | Single rule source (`scripts/guard.cjs`), two enforcement points |
| Layer boundaries | ESLint (static) | Package-level flat config in `apps/api` | Compile-time/lint-time; no runtime component |
| Result / value objects | API domain (`shared/domain`) | — | D-01/D-02: never in web or contracts |
| Request/response schemas | `packages/contracts` | web (form shape), api (HTTP boundary) | Shape validation only; invariants stay in domain (D-02) |
| `import.meta.env` reading | Web `src/config/env.ts` only | Jest `moduleNameMapper` stub | Isolates the ESM-only syntax from Jest |
| `/health`, `createApp` | API (infrastructure/http) | — | Smoke target for Nest 12 + Jest ESM allowlist |
| Branch protection | GitHub repo settings (`gh api`) | Docs in README | Out-of-tree configuration; proposed command, user confirms |

## Standard Stack

Versions below are the pins already fixed in CLAUDE.md/STACK.md. This session re-confirmed on the npm registry (2026-12-15): jest 30.5.2, @swc/jest 0.2.39, @swc/core 1.16.31, jest-environment-jsdom 30.5.2, identity-obj-proxy 3.0.0, supertest 7.3.2, tsx 4.23.16, zod 4.6.7, @nestjs/core 12.7.0 (engines node >=20), globals 17.15.0, @types/node 24.19.5 (latest 24.x).

### Core (installed in this phase)
| Library | Version | Purpose | Where / feature |
|---------|---------|---------|-----------------|
| jest + @swc/jest + @swc/core | 30.5.2 + 0.2.39 + 1.16.31 | Test runner and transformer | root (guard tests, F2), api (F3), web (F4), contracts (F5) |
| jest-environment-jsdom | 30.5.2 | Web DOM env | web |
| @nestjs/common, core, platform-express, testing | 12.7.0 | Minimal API | api (F3) |
| supertest + @types/supertest | 7.3.2 + 7.2.1 | `/health` HTTP test | api |
| reflect-metadata, rxjs | 0.2.2, 7.8.2 | Nest peers | api |
| tsx | 4.23.16 | `main.ts` local dev entry | api |
| zod | 4.6.7 | Schemas | contracts (web/api consume via contracts) |
| react, react-dom, @reduxjs/toolkit, react-redux, vite, @vitejs/plugin-react | 19.3.1, 19.3.1, 2.16.0, 9.3.1, 8.4.4, 6.3.1 | Web scaffold | web (F4) |
| @testing-library/react (+dom 10.4.2), jest-dom 8.0.0, user-event | 16.3.3, 8.0.0, 14.6.15 | Component test | web |
| identity-obj-proxy | 3.0.0 | CSS mock | web |
| globals | 17.15.0 | ESLint node/jest globals for `.cjs` files | root (F2) |
| @types/node | ^24 | Node types matching Lambda runtime | root/apps (F1) |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `no-restricted-imports` | `eslint-plugin-boundaries` 7.4.5 (peer `eslint >=6`) | Plugin needs element/settings DSL and its own resolver config; native rule needs only glob groups and also catches `import type`. Native chosen (lab-verified). |
| Guard in `.cjs` | Guard in `.mjs` | `.mjs` under Jest 30 needs swc transform for `.mjs` or `--experimental-vm-modules`; `.cjs` runs untransformed. |
| `pnpm/action-setup@v6` | `corepack enable` | corepack bundling is being phased out of newer Node lines; the action reads `packageManager` (pnpm@10.34.6) |

**Installation (per feature, exact pins as in STACK.md):**
```bash
# F1 (root)
pnpm add -Dw @types/node@^24
# F2 (root): guard tests + eslint globals for .cjs
pnpm add -Dw jest@30.5.2 globals@17.15.0
# F3 api / F4 web / F5 contracts: use the command lines from STACK.md "Installation"
```

## Package Legitimacy Audit

`slopcheck` could not be installed in this session (the install command was denied by the permission classifier), so the audit below is registry-only. Every package is a pin copied from the project's own CLAUDE.md/STACK.md (itself registry-verified on 2026-12-15) and is a mainstream, long-lived package; only existence and current version were re-checked here via `npm view`. Per the provenance rule they remain `[ASSUMED]` until slopcheck or a human confirms; the planner should add one `checkpoint:human-verify` ("run `pnpm install`, review the `pnpm-lock.yaml` diff and the pnpm ignored-build-scripts notice") before the first install of each feature.

| Package | Registry | Existence/version checked | Postinstall | slopcheck | Disposition |
|---------|----------|---------------------------|-------------|-----------|-------------|
| jest, @swc/jest, @swc/core, jest-environment-jsdom | npm | yes (versions above) | `@swc/core`: `node postinstall.js` (native binary arrives via optional deps) | not run | [ASSUMED] gate with human-verify |
| @nestjs/* 12.7.0, supertest, tsx, zod, globals, identity-obj-proxy | npm | yes | none checked beyond `@swc/core` | not run | [ASSUMED] gate with human-verify |
| react, RTK, react-redux, vite, RTL | npm | pins from STACK.md; not re-queried here | — | not run | [ASSUMED] |

**Packages removed:** none. **Flagged suspicious:** none observed. pnpm 10 blocks dependency build scripts by default; in the scratch lab `@swc/core` installed and ran with no allowlist, but if a binary is missing add `onlyBuiltDependencies: [@swc/core, esbuild, sharp]` to `pnpm-workspace.yaml`.

## Architecture Patterns

### Delivery sequence and the "CI on a PR with no apps" constraint

```
F1 toolchain+CI  -> workflow with ONLY `quality` job; turbo runs 0 packages (exit 0, verified)
F2 guards        -> adds scripts/guard.cjs, hooks, `guard` job; root jest for guard tests
                    => AFTER F2 merges and both checks ran green once: propose branch protection
F3 api           -> first workspace package; coverage script now has something to check
F4 web           -> adds dist/ grep with --require apps/web/dist
F5 contracts     -> consumption tests in web and api; contracts own threshold
```

Constraints for the planner:
- **F1 PR:** `quality` must pass with zero packages. `pnpm install --frozen-lockfile` works with an empty workspace; `turbo run lint typecheck test:cov build` prints "No tasks were executed" and exits 0 (verified locally). `check-coverage-thresholds` skips a directory that has no `package.json`.
- **Do not list `guard` in F1**: referencing a script that does not exist yet would fail the PR. Do not require `guard` in branch protection before F2 merged, otherwise the required check never reports and blocks the merge permanently.
- The check name that branch protection matches is the **job name**; set `name: guard` and `name: quality` explicitly and never rename them afterward.
- Protection is applied with a command the user confirms (D-16). While it is not yet applied, F1/F2 PRs are still merged manually by the user.
- Old obfuscated pattern in `.husky/pre-commit` stays until F2 replaces it (D-04). The history keeps it by D-05; because the pattern text contains regex brackets it does not equal the brand, **so term normalization in the guard must never strip punctuation like `[` `]`** (see Pitfall 3), otherwise the guard flags the repo's own history.
- Run `node scripts/guard.cjs history` once locally with the real `.guard-terms` during F2 *before* opening the PR; if old commits already match, that is a go/no-go finding for the user (D-05 says no rewrite).

### System Architecture Diagram

```
 developer machine                                   GitHub
 ----------------                                    ------
 git commit ──> .husky/pre-commit ──> guard staged  ─┐
                                      + lint-staged   │  scripts/guard.cjs  (single rule source)
 git commit -m ─> .husky/commit-msg ─> guard commit-msg + commitlint   ├─ loadTerms(env FORBIDDEN_TERMS | .guard-terms)
 git push ──────> .husky/pre-push ───> guard branch (stdin refs)       ├─ secret rules (generic regexes, allowlist)
                                                                       └─ redact() -> never prints a term
 PR / push main ─> workflow ci.yml
      ├─ job guard   (checkout fetch-depth 0, node 24, NO install)
      │     guard ci : tree + history(all refs, author, msgs, added lines) + head_ref + PR title/body
      └─ job quality (checkout, pnpm cache, install --frozen-lockfile)
            1 check-coverage-thresholds.cjs  (fail fast)
            2 format:check, turbo lint typecheck test:cov build
            3 pnpm test:guard (root jest, coverage v8, threshold 80)
            4 guard dist  (apps/*/dist, secret rules + terms)
```

### Recommended Project Structure
```
.github/workflows/ci.yml
.github/pull_request_template.md
scripts/
  guard.cjs                       # CLI (argv, git, stdout); thin
  guard-core.cjs                  # pure functions (testable)
  check-coverage-thresholds.cjs
  jest.config.cjs                 # root jest for scripts (coverageProvider v8, threshold 80)
  __tests__/guard-core.test.cjs, guard-cli.test.cjs, check-coverage.test.cjs
.husky/pre-commit  commit-msg  pre-push
.guard-terms                      # gitignored, one term per line
apps/api/  apps/web/  packages/contracts/
```

### Pattern 1: CI workflow (`.github/workflows/ci.yml`)
Action majors verified via `gh api releases/latest`: actions/checkout v7.0.1, actions/setup-node v7.2.0, pnpm/action-setup v6.1.1 (README documents `version: 10` and omission when `packageManager` is set). [VERIFIED: github releases API]
```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  guard:                       # F2 adds this job
    name: guard
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
        with: { fetch-depth: 0 }        # git log --all needs full history + all branch refs
      - uses: actions/setup-node@v7
        with: { node-version-file: .nvmrc }
      - name: Guard (tree, history, branch, PR text)
        env:                             # untrusted values via env, never interpolated in run:
          FORBIDDEN_TERMS: ${{ secrets.FORBIDDEN_TERMS }}
          GUARD_HEAD_REF: ${{ github.head_ref || github.ref_name }}
          GUARD_PR_TITLE: ${{ github.event.pull_request.title }}
          GUARD_PR_BODY: ${{ github.event.pull_request.body }}
        run: node scripts/guard.cjs ci --require-terms

  quality:
    name: quality
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6          # reads packageManager pnpm@10.34.6
      - uses: actions/setup-node@v7
        with: { node-version-file: .nvmrc, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: node scripts/check-coverage-thresholds.cjs        # F1 ships this
      - run: pnpm format:check
      - run: pnpm turbo run lint typecheck test:cov build
      - run: pnpm test:guard                                   # F2+
      - name: Secret scan of build output (F2+)
        env: { FORBIDDEN_TERMS: ${{ secrets.FORBIDDEN_TERMS }} }
        run: node scripts/guard.cjs dist --require-terms
```
Notes: each package's own `test:cov` script already runs `jest --coverage --ci`. `FORBIDDEN_TERMS` is empty for fork PRs and Dependabot, so `--require-terms` fails them by design (solo repo; acceptable, document it). `format:check` hits `.planning` ignore already in `.prettierignore`.

### Pattern 2: API Jest config (`apps/api/jest.config.cjs`) — from STACK.md, lab-verified
```js
const swc = ['@swc/jest', { jsc: { target: 'es2022',
  parser: { syntax: 'typescript', decorators: true },
  transform: { legacyDecorator: true, decoratorMetadata: true } },
  module: { type: 'commonjs' } }];
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': swc, '^.+\\.m?js$': ['@swc/jest', { module: { type: 'commonjs' } }] },
  // Nest 12 core packages are ESM-only -> transform them to CJS (no --experimental-vm-modules)
  transformIgnorePatterns: ['/node_modules/(?!(\\.pnpm|@nestjs|load-esm|@standard-schema)/)'],
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/main.ts', '!src/lambda.ts'],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
};
```
Scripts: `"test": "jest --ci"`, `"test:cov": "jest --coverage --ci"`, `"typecheck": "tsc --noEmit"`, `"lint": "eslint . && node scripts/lint-boundaries.check.mjs"`. Decision for the planner: do NOT exclude `*.module.ts` (STACK.md's sample excludes it; CLAUDE.md forbids it).
Required test: boot the real `AppModule` and hit `GET /health` with supertest, with explicit `@Inject(...)` in every constructor.

### Pattern 3: Web Jest config (`apps/web/jest.config.cjs`) — from STACK.md, lab-verified
```js
module.exports = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],            // import '@testing-library/jest-dom'
  transform: { '^.+\\.[tj]sx?$': ['@swc/jest', {
    jsc: { target: 'es2022', parser: { syntax: 'typescript', tsx: true },
           transform: { react: { runtime: 'automatic' } } },
    module: { type: 'commonjs' } }] },
  transformIgnorePatterns: ['/node_modules/(?!(\\.pnpm)/)'],
  moduleNameMapper: {
    '/config/env$': '<rootDir>/test/env.mock.ts',
    '\\.(css)$': 'identity-obj-proxy',
    '\\.(png|jpe?g|webp|avif|svg)(\\?.*)?$': '<rootDir>/test/file.mock.cjs',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/main.tsx', '!src/config/env.ts'],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
};
```
`test/file.mock.cjs` must export the imagetools shape `{ sources: {}, img: { src: 'stub.png', w: 1, h: 1 } }` (not a bare string) once images arrive (later phase). `src/config/env.ts` is the only file with `import.meta`; put parsing logic in a separate pure module that IS tested.

### Pattern 4: Contracts Jest config (`packages/contracts/jest.config.cjs`)
Same swc transform as api but `testEnvironment: 'node'`, no decorators, `moduleNameMapper` for `.js` specifiers, `collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts']`, threshold 80 (D-17). `"build"` script absent on purpose (JIT package, Turbo skips tasks a package does not define).

### Pattern 5: `packages/contracts` as a just-in-time TS-source package
```jsonc
// packages/contracts/package.json
{ "name": "@checkout/contracts", "version": "0.0.0", "private": true,
  "exports": { ".": { "types": "./src/index.ts", "default": "./src/index.ts" } },
  "dependencies": { "zod": "4.6.7" } }
```
- Use relative specifiers with `.js` suffix inside contracts (`export * from './delivery.js'`) — valid under both api `NodeNext` and web `bundler`.
- Keep the `default` condition: Jest's jsdom environment adds the `browser` condition and a bare `types`-only export would not resolve.
- Consumer: `"@checkout/contracts": "workspace:*"` in api and web.
- Verified this session (scratch lab, TS 6.0.3, zod 4.6.7, Jest 30.5.2, @swc/jest 0.2.39): `tsc --noEmit` passes for an api project (`NodeNext`) and a web project (`bundler`); a Jest test importing the schema passes in `node` and `jsdom` environments (it also passed without the `.js` mapper in that tiny lab, so keep the mapper only as insurance). [VERIFIED: local lab]
- Vite side (`vite build`/dev resolving linked workspace TS source with `.js` specifiers) was not executed here. Vite resolves `.js` -> `.ts` for TS importers and does not pre-bundle linked deps. [ASSUMED] Verify in F5 with one `vite build` that imports the contracts barrel.

### Pattern 6: Layer boundaries with native `no-restricted-imports` (lab-verified on ESLint 10)
Put this in `apps/api/eslint.config.mjs` (spread the root config first). In flat config two matching blocks replace (not merge) the rule options, so each layer has one block and `domain` and `application` globs never overlap.
```js
const domainBan = [
  { group: ['@nestjs/*', '@nestjs/**'], message: 'domain must not import Nest' },
  { group: ['@aws-sdk/*', '@aws-sdk/**', '@smithy/**'], message: 'domain must not import AWS' },
  { group: ['zod', 'zod/**'], message: 'domain must not import Zod' },
  { group: ['@checkout/contracts', '@checkout/contracts/**'], message: 'domain must not import contracts' },
  { group: ['**/infrastructure', '**/infrastructure/**'], message: 'domain must not import infrastructure' },
  { group: ['**/application', '**/application/**'], message: 'domain must not import application' },
];
const applicationBan = [
  { group: ['**/infrastructure', '**/infrastructure/**'], message: 'application must not import infrastructure' },
  { group: ['@nestjs/*', '@aws-sdk/*', '@smithy/**', 'zod', 'zod/**', '@checkout/contracts', '@checkout/contracts/**'], message: 'application is framework-free' },
];
export default [
  ...rootConfig,
  { files: ['src/**/domain/**/*.ts'], rules: { 'no-restricted-imports': ['error', { patterns: domainBan }] } },
  { files: ['src/**/application/**/*.ts'], rules: { 'no-restricted-imports': ['error', { patterns: applicationBan }] } },
];
```
Executed result: Nest, `zod`, `zod/v4` (including `import type`), contracts, `@aws-sdk/lib-dynamodb` and `../infrastructure/x` were all reported in `domain`; `application` reported infrastructure and Nest; the same imports in `infrastructure` produced 0 errors; `src/shared/domain/**` is covered by the `**/domain/**` glob. [VERIFIED: local lab]
Rule self-test (so the rule cannot silently stop working): a node script `apps/api/scripts/lint-boundaries.check.mjs` using `new ESLint({ cwd }).lintText(code, { filePath: 'src/orders/domain/a.ts' })` and asserting error counts (verified to work with a virtual path). Do it as a plain node script, not inside Jest (Jest cannot dynamic-import the `.mjs` flat config without `--experimental-vm-modules`). [ASSUMED for the Jest limitation, VERIFIED for the script]
Limits to document: the core rule does not catch `require()` or non-literal dynamic `import()`; acceptable because the domain is plain TS.

### Pattern 7: Root ESLint override for `.cjs` scripts (verified failure without it)
Running the current root config on a `.cjs` file reports `@typescript-eslint/no-require-imports` and `no-undef` for `require/module/process` (reproduced). Add to `eslint.config.mjs`:
```js
import globals from 'globals';
{ files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs', globals: globals.node },
  rules: { '@typescript-eslint/no-require-imports': 'off', 'no-console': 'off' } },
{ files: ['scripts/**/*.test.cjs'], languageOptions: { globals: globals.jest } },
```
Add a root script `"lint:scripts": "eslint scripts eslint.config.mjs"` and run it in `quality`. (Root has no `lint` script that Turbo runs; Turbo only sees workspace packages.)

### Pattern 8: Coverage-threshold checker (`scripts/check-coverage-thresholds.cjs`)
Robust approach: do not parse text; `require()` the `.cjs` config (so computed values work) and assert.
```js
// for each of apps/web, apps/api, packages/contracts: skip if no package.json
// require jest.config.cjs (missing -> fail "jest.config.cjs required")
// assert cfg.coverageThreshold.global has statements/branches/functions/lines, typeof number, >= 80
// assert no other coverageThreshold key (path/glob) has a value < 80 (per-path overrides cannot weaken it)
// assert Array.isArray(cfg.collectCoverageFrom) && some entry starts with 'src/'
// assert package.json scripts['test:cov'] includes '--coverage'
// assert cfg.coveragePathIgnorePatterns does not include 'src' (anything broader than node_modules)
// MIN = 80 hard-coded here; exit 1 with the list of failures
```
Mandate `.cjs` for Jest configs so this works; fail on `jest.config.ts/js/mjs`. Jest itself enforces the threshold at run time (lab: with 75/66/50/75 it printed four "does not meet global threshold" lines and exited 1). [VERIFIED: local lab]

### Pattern 9: Guard design (`scripts/guard.cjs` + `scripts/guard-core.cjs`)

CLI modes (exit 0 ok, 1 violation, 2 config error); flags `--require-terms` (CI: empty terms is an error), `--quiet`:

| Mode | Input | Used by |
|------|-------|---------|
| `staged` | `git diff --cached --name-only -z --diff-filter=ACMR`; content via `git show :<path>` (staged blob, not working tree); also scans file *names* | pre-commit |
| `commit-msg <file>` | message file | commit-msg |
| `branch [name]` | name, default `git rev-parse --abbrev-ref HEAD`; pre-push also reads stdin lines `<local ref> <local sha> <remote ref> <remote sha>` and checks both ref names | pre-push, CI |
| `tree` | `git ls-files -z` (tracked files; works on Windows and Linux) | CI |
| `history` | `git log --all --format=%H%n%an <%ae>%n%cn <%ce>%n%B` + `git for-each-ref --format=%(refname)` + added lines of `git log --all -p -U0` | CI |
| `dist [dirs]` | recursive walk of `dist/` dirs (default: `apps/*/dist`), text files (`.js .css .html .map .json`) | CI quality |
| `ci` | runs tree + history + branch (from `GUARD_HEAD_REF`) + text checks of `GUARD_PR_TITLE`, `GUARD_PR_BODY` | CI guard |

Design rules:
- **Terms source:** `process.env.FORBIDDEN_TERMS` (newline or comma separated) else `.guard-terms` (one per line, `#` comments, UTF-8, tolerate CRLF). Missing both: local = warn and still run secret rules (D-06); `--require-terms` = exit 2.
- **Matching:** case-insensitive; escape regex metacharacters; between word parts of a term allow `[\s._-]*` (so `foo bar`, `foo-bar`, `foobar` match). Do NOT strip other punctuation.
- **Never leak:** output only `rule-id`, redacted path and line number, never the matched text. Rule ids for terms are `TERM#<index>` (index in the list). Redact terms inside file paths in messages (`***`). In CI also print `::add-mask::<term>` for each loaded term (the runner consumes this command line; it is not shown) as defense in depth, because masking of a multi-term secret value only covers the whole string. [CITED: docs.github.com workflow commands `add-mask`; ASSUMED that the multi-term secret is not masked per-term]
- **Secret rules (generic, no brand):**
  - `KEY_PREFIXED`: `\b(?:pub|prv|prod|stag|test)_[a-z]{0,10}_?[A-Za-z0-9]{16,}\b` style prefix for public/private sandbox keys; `\b<env-prefix>_(?:events|integrity)_[A-Za-z0-9]{12,}\b` (env-prefix list kept as data) for events/integrity keys (make prefix lists data, so adding one is a one-line change; the sandbox HOST goes in the terms secret, not in the repo, since a literal host would reveal the provider).
  - `HEX_LONG`: `\b[0-9a-fA-F]{40,}\b` in `dist/`; `{32,}` in tree (SHA-1 40 / SHA-256 64 / MD5 32).
  - `AWS_ACCESS_KEY`: `\b(?:AKIA|ASIA)[0-9A-Z]{16}\b`; `PRIVATE_KEY_BLOCK`: `-----BEGIN [A-Z ]*PRIVATE KEY-----`.
  - Allowlist (explicit, in code, by exact path): `.env.example` (short placeholders like `xxx` never reach `{16,}`, but allow the file for the key-prefix rule anyway), `pnpm-lock.yaml` for `HEX_LONG` only. Never allowlist by directory.
- **Skip binaries** (NUL byte in first 8 KB) and `node_modules`; scan `.planning/` too.
- **Self-immunity:** guard source holds no terms. Its tests must build secret-looking fixtures at runtime (`'pre' + 'fix_' + 'a'.repeat(20)`) and inject synthetic terms as function arguments; otherwise the tree scan flags `guard.test.cjs`. Do not allowlist the test file by path (that is a hole).
- **Branch convention:** `^(feat|fix|docs|chore|refactor|test|ci|build|perf|style|revert)/[a-z0-9][a-z0-9._-]*$` plus the literal `main`. Existing branch `docs/phase-01-context` conforms. Planner decision: `gsd/*` and `dependabot/*` are not allowed unless added.
- **Testability:** `guard-core.cjs` exports pure functions (`parseTerms`, `buildTermRegexes`, `scanText`, `scanFileList`, `checkBranchName`, `redact`, `isBinary`) with git/fs injected; `guard.cjs` only wires argv/stdout/spawnSync. Add 2-3 end-to-end tests that spawn `node scripts/guard.cjs ...` inside a temp `git init` repo (works on Windows/Linux). Spawned processes are not counted by coverage, so unit tests carry the 80%.
- **Jest for scripts:** `scripts/jest.config.cjs`: `testEnvironment: 'node'`, `testMatch: ['<rootDir>/__tests__/**/*.test.cjs']`, no transform, `coverageProvider: 'v8'`, `collectCoverageFrom: ['<rootDir>/*.cjs','!<rootDir>/jest.config.cjs']`, threshold 80. Verified: `.cjs` source + `.test.cjs` + v8 provider instruments correctly with no transform. [VERIFIED: local lab] Root script: `"test:guard": "jest -c scripts/jest.config.cjs --coverage --ci"`.
- **Hooks (Husky 9, plain sh, work in Git Bash and Linux):**
  - `.husky/pre-commit`: `node scripts/guard.cjs staged` then `pnpm exec lint-staged` (delete the obfuscated grep).
  - `.husky/commit-msg`: `node scripts/guard.cjs commit-msg "$1"` then `pnpm exec commitlint --edit "$1"`.
  - `.husky/pre-push`: `node scripts/guard.cjs branch --stdin` (reads the stdin ref list git provides).
  - `.gitignore`: add `.guard-terms`.
- **PR text:** CI reads title/body from env, so a hostile title cannot inject shell.

### Pattern 10: Result / AsyncResult / value objects (shape from ARCHITECTURE.md, D-03)
- Files: `apps/api/src/shared/domain/{result,async-result,money,email,quantity}.ts` (+ `index.ts` barrel excluded only if it is pure re-exports).
- Errors as plain-object unions: `type InvalidMoney = { kind: 'InvalidMoney'; reason: 'NotSafeInteger' | 'Negative' | 'UnsupportedCurrency' }`, `InvalidEmail`, `QuantityOutOfRange { min, max }`. Switch exhaustiveness via a `assertNever(x: never)` helper tested once.
- `Result` required by FND-05: `ok/err`, `map`, `flatMap`, `mapErr`, `tap`, `match`; extras (discretion): `Result.all`, `Result.fromThrowable`. `AsyncResult`: `of`, `map`, `flatMap`, `mapErr`, `tap`, `recover`, `then` (PromiseLike).
- Money: integer cents (`Number.isSafeInteger`), currency `'COP'`; `add`, `multiply(qty)`, `equals`; all return `Result` where invalid input is possible (overflow of safe integer on `add`/`multiply` is an error case worth a test).
- Email: trim + lowercase, simple structural check, max length 254; Quantity: `create(n, { max })`, integer, `1..max`.
- Type-level tests: use `expectTypeOf`-free approach (Jest): a `*.types.test.ts` with `// @ts-expect-error` lines and `typecheck` (tsc) as the verifier; SUMMARY.md asked for "type-inference tests".
- Test the Err branches deliberately: branch coverage is where ROP code loses points (PITFALLS #22).

### Pattern 11: Branch protection command (PROPOSE ONLY, do not run)
Body shape confirmed against the REST docs (required top-level keys: `required_status_checks`, `enforce_admins`, `required_pull_request_reviews`, `restrictions`; `contexts` required inside `required_status_checks`, `checks` optional). [CITED: docs.github.com/en/rest/branches/branch-protection] `gh` 2.103.3 is installed. Solo repo, so no required reviews (a required approval would block self-merge); `restrictions` is org-only, so `null`.
```bash
gh api -X PUT repos/<OWNER>/checkout-challenge/branches/main/protection --input - <<'EOF'
{
  "required_status_checks": { "strict": true, "contexts": ["guard", "quality"] },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF
```
Ask the user to confirm `enforce_admins` (false lets the owner merge in an emergency; true is stricter and also stops direct pushes by the owner). Also create the secret by the user, interactively so the value is not in shell history or in this repo: `gh secret set FORBIDDEN_TERMS` (paste on stdin). Verify afterwards with `gh api repos/<OWNER>/checkout-challenge/branches/main/protection --jq .required_status_checks.contexts`.

### Anti-Patterns to Avoid
- Putting the guard in `.mjs` and adding Jest ESM flags: `.cjs` avoids all of it.
- Listing `guard` as a required check before the job exists.
- Interpolating `${{ github.head_ref }}` or the PR title inside `run:` (script injection); always via `env:`.
- `eslint-disable` comments or `--max-warnings` games in boundary rules; a hit means move the code.
- `coverageThreshold` set only in CI flags (invisible to an evaluator opening `jest.config`).
- Excluding `*.module.ts`/controllers from coverage; allowed exclusions are `main.ts`, `lambda.ts`, `src/config/env.ts`, `*.d.ts`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Coverage enforcement | Parsing coverage reports in CI | Jest `coverageThreshold` (exits 1) + config checker | Native, 4 metrics, already proven |
| Layer rule engine | Custom ESLint plugin | `no-restricted-imports` `patterns` | Verified including `import type` |
| Conventional commits | Regex in a hook | commitlint (already installed) | Existing config |
| Staged-file formatting | Custom scripts | lint-staged (existing) | Existing |
| Hashing/compare | n/a this phase | `node:crypto` later | — |
| Zod -> TS types | Handwritten duplicate interfaces | `z.infer` | Single source |
| Secret scanning (general) | — | **Do** hand-roll the small regex set per D-07 (explicit decision: no gitleaks) | Locked decision |

**Key insight:** every gate in this phase is a thin wrapper over a native tool exit code; the novel code is only the guard, and it is isolated and unit-tested.

## Runtime State Inventory

Not a rename/migration phase, but one state item matters: the obfuscated pattern in `.husky/pre-commit` and its presence in earlier git commits.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | None - no datastore exists yet | none |
| Live service config | None. New: GitHub Actions secret `FORBIDDEN_TERMS` and branch protection live outside git | user creates secret (`gh secret set`); user confirms protection command |
| OS-registered state | None | none |
| Secrets/env vars | Local `.guard-terms` (gitignored, new); `.env` exists locally and is already ignored | add `.guard-terms` to `.gitignore` |
| Build artifacts | `node_modules` exists with root devDeps only | `pnpm install` after each feature adds deps |
| Git history | Obfuscated pattern in earlier commits (D-05: not rewritten) | Keep guard normalization from collapsing punctuation; run `history` locally once before F2 PR |

## Common Pitfalls

### Pitfall 1: Required check that never reports
**What goes wrong:** Branch protection requires `guard`/`quality` but a PR cannot produce one (job renamed, workflow path-filtered, or job not yet created) so the merge is blocked forever.
**How to avoid:** Never use `paths:` filters on the workflow; set explicit `name:` on jobs; apply protection after F2 with both jobs green once.

### Pitfall 2: Threshold checker can be bypassed by config shape
**What goes wrong:** Someone moves the threshold into a path-specific key, `projects`, or a `.ts` config.
**How to avoid:** The checker rejects non-`.cjs` configs and any lower value anywhere in `coverageThreshold`; it also requires `collectCoverageFrom` so untested files count.

### Pitfall 3: Guard flags the repo's own history
**What goes wrong:** Normalizing terms by stripping non-alphanumerics makes the old obfuscated regex text match the real term, so `history` fails permanently (history is not rewritten, D-05).
**How to avoid:** Only allow whitespace, dot, underscore, hyphen between term parts; test with a fixture containing a bracket-obfuscated form that must NOT match.

### Pitfall 4: Guard's own tests trip the guard
**What goes wrong:** Fixtures containing secret-shaped strings are scanned by `tree`.
**How to avoid:** Build fixtures at runtime by concatenation; inject synthetic terms.

### Pitfall 5: Secret leaks via the guard output or CI log
**What goes wrong:** Error messages echo the matching line; GitHub only masks the whole secret string, not each term.
**How to avoid:** Print rule id + redacted path + line number only; emit `::add-mask::` per term in CI; add a Jest test that greps all outputs of a failing run for the synthetic term.

### Pitfall 6: Hex rule false positives in `dist/` and lockfile
**What goes wrong:** Bundles can contain long hex constants (hashes in libraries, source maps), failing every build.
**How to avoid:** Hex threshold 40+ in dist, key-prefix rules carry the real value; calibrate on the first real web build in F4 and allowlist by exact (rule, file) with a comment, never by directory. Confidence MEDIUM until run on a real bundle.

### Pitfall 7: `git log --all` is shallow or partial in Actions
**What goes wrong:** Default checkout is depth 1 and the PR checkout is a merge commit, so history appears short and other branches missing.
**How to avoid:** `fetch-depth: 0` on the guard job; for PRs, history scanned includes the merge ref.

### Pitfall 8: Pre-push stdin not read, or tag deletions
**What goes wrong:** `git push --delete` or tag pushes send an all-zero local sha.
**How to avoid:** Ignore all-zero local sha lines; validate the remote ref name when it is a branch.

### Pitfall 9: swc coverage distorts branches
**What goes wrong:** Down-leveled syntax adds synthetic branches.
**How to avoid:** `target: 'es2022'` in every swc config (already in recipes).

### Pitfall 10: Nest DI works under tsx/Jest but fails under esbuild bundle
**What goes wrong:** Missing `@Inject(...)` is not caught until Lambda (F3 phase 3).
**How to avoid:** Explicit `@Inject` everywhere from the first provider; the real-`AppModule` boot test.

### Pitfall 11: Windows line endings and paths
**What goes wrong:** `.guard-terms` with CRLF leaves `\r` on terms; backslash paths in redaction.
**How to avoid:** Split on `/\r?\n/`, trim; normalize paths with `path.posix` for rule output; use `git ... -z` and NUL splitting.

## Code Examples

### Jest-executed guard unit test skeleton (CJS, no transform)
```js
// scripts/__tests__/guard-core.test.cjs
const { buildTermRegexes, scanText, redact } = require('../guard-core.cjs');
const term = ['acme', 'corp', 'x'].join('');           // synthetic, built at runtime
test('term hit is reported without the term text', () => {
  const rx = buildTermRegexes([term]);
  const hits = scanText(`hello ${term.toUpperCase()}`, 'a.md', { rx });
  expect(hits).toEqual([{ rule: 'TERM#0', file: 'a.md', line: 1 }]);
  expect(JSON.stringify(hits)).not.toContain(term);
});
test('bracket-obfuscated form does not match', () => {
  const rx = buildTermRegexes([term]);
  expect(scanText(`${term.slice(0, 1)}[${term.slice(1, 2)}]${term.slice(2)}`, 'h.sh', { rx })).toEqual([]);
});
```

### API health test
```ts
// apps/api/src/app.e2e.test.ts (name the file so jest testMatch picks it)
import request from 'supertest';
import { createApp } from './app';
it('GET /health returns ok', async () => {
  const app = await createApp({ logger: false });
  await app.init();
  await request(app.getHttpServer()).get('/health').expect(200).expect({ status: 'ok' });
  await app.close();
});
```

### Contracts consumption test (api and web both)
```ts
import { DeliverySchema } from '@checkout/contracts';
it('rejects empty city', () => {
  expect(DeliverySchema.safeParse({ city: '' }).success).toBe(false);
});
```
(Verified pattern in lab with an equivalent `Delivery` schema.)

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| ts-jest | `@swc/jest` (no TS program) | No NodeNext/TS 6 conflicts |
| `eslint-plugin-import` boundary hacks | native `no-restricted-imports` per `files` block | Works in ESLint 10 flat config |
| pnpm via corepack | `pnpm/action-setup@v6` reading `packageManager` | Pinned and cached |
| Nest 11 + class-validator | Nest 12 + Standard Schema | Jest needs ESM allowlist |

**Deprecated/outdated:** `redux-persist`, `@vendia/serverless-express` (not in this phase). `pnpm/setup` is for pnpm >= 11 only, so not used with the pinned pnpm 10.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | All listed packages are legitimate (slopcheck did not run; versions confirmed by `npm view` only) | Package Legitimacy | Supply-chain; mitigated by lockfile review checkpoint |
| A2 | Vite 8 resolves `.js` specifiers to `.ts` inside a linked workspace package and does not pre-bundle it | Pattern 5 | F5 `vite build` fails; fallback: drop `.js` suffix and make contracts CJS-mode (no `"type":"module"`) |
| A3 | `::add-mask::` per term is needed because a multi-term secret is masked only as a whole string | Pattern 9 | Extra redundant line only |
| A4 | Jest cannot load an ESM `.mjs` flat config without `--experimental-vm-modules`, hence the rule self-test runs as a node script | Pattern 6 | Could be a Jest test instead; low impact |
| A5 | Hex `{40,}` in `dist/` will not collide with real bundle content | Pitfall 6 | Needs allowlist/calibration in F4 |
| A6 | `gsd/*` and `dependabot/*` branches are not wanted in the branch regex | Pattern 9 | A tool-created branch is rejected at pre-push |
| A7 | `enforce_admins: false` is the owner's preference | Pattern 11 | User chooses at confirmation |

## Open Questions (RESOLVED)

1. **Does the existing history already match the real terms?** Unknown until the user runs `history` with their `.guard-terms`. Recommendation: run it before the F2 PR; if hits exist, stop and ask the user (D-05 says do not rewrite, so the guard would need a history baseline/allowlist by commit sha).
   RESOLVED: plan 01-02 Task 4 runs `node scripts/guard.cjs history --require-terms` with the real `.guard-terms` before pushing `feat/guards`; any hit stops the plan with a user checkpoint that lists only redacted rule ids and short shas (no rewrite, per D-05). Full git SHAs recorded in `.planning/**` markdown are handled by the 40-char git SHA exemption of `HEX_LONG` (plan 01-02 Task 1).
2. **Guard coverage threshold:** discretion item. Recommendation: yes, threshold 80 on `scripts/*.cjs` (own Jest config), run in `quality`, not part of FND-02's apps requirement.
   RESOLVED: plan 01-01 Task 2 creates `scripts/jest.config.cjs` with `coverageThreshold.global` 80 on all four metrics over `scripts/*.cjs`, exposed as root `test:scripts` (alias `test:guard`) and run in the `quality` job (plan 01-01 Task 3); `check-coverage-thresholds.cjs` also enforces it via `checkScriptsConfig`.
3. **Guard tests location:** recommended root `scripts/__tests__` (no extra workspace; `jest` added as root devDependency).
   RESOLVED: root `scripts/__tests__/` holds `check-coverage.test.cjs` (plan 01-01 Task 2) and `guard-core.test.cjs` / `guard-cli.test.cjs` (plan 01-02 Tasks 1-2); `jest@30.5.2` is a root devDependency (plan 01-01 Task 2).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | everything | yes | v24.21.0 | — |
| pnpm | workspaces | yes | 10.34.6 | — |
| gh CLI | branch protection, secret | yes | 2.103.3 | manual in GitHub UI |
| git | guard | yes | present | — |
| turbo | tasks | yes | 2.11.14 (2.11.15 latest) | — |
| slopcheck | package audit | no (install denied) | — | human-verify checkpoint |
| Docker | not needed this phase | not checked | — | — |

**Missing with no fallback:** none. **Missing with fallback:** slopcheck.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Jest 30.5.2 + @swc/jest 0.2.39 (api, web, contracts); Jest plain CJS + v8 coverage (scripts) |
| Config files | `apps/api/jest.config.cjs`, `apps/web/jest.config.cjs`, `packages/contracts/jest.config.cjs`, `scripts/jest.config.cjs` (all created in this phase) |
| Quick run | `pnpm --filter <pkg> exec jest --ci` / `pnpm test:guard` |
| Full suite | `pnpm turbo run lint typecheck test:cov build && pnpm test:guard && node scripts/check-coverage-thresholds.cjs` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FND-01 | engines >=24, .nvmrc 24, workflow uses `.nvmrc` | static check | `node -e "const p=require('./package.json');if(!/>=24/.test(p.engines.node))process.exit(1)" && grep -q '^24' .nvmrc && grep -q 'node-version-file: .nvmrc' .github/workflows/ci.yml` | Wave 0 (F1) |
| FND-02 | CI runs 4 steps; fails below 80 | integration | `node scripts/check-coverage-thresholds.cjs`; negative test in `check-coverage.test.cjs` with a temp config at 79; `actionlint` optional; one deliberate red PR/branch proof recorded in the PR description | Wave 0 (F1) |
| FND-03 | api and web each run a real test | unit/integration | `pnpm --filter api test:cov`, `pnpm --filter web test:cov` | Wave 0 (F3, F4) |
| FND-04 | web and api consume contracts | unit + typecheck | `pnpm --filter api exec jest --ci -t contracts`, `pnpm --filter web exec jest --ci -t contracts`, `pnpm turbo run typecheck`, `pnpm --filter web build` | Wave 0 (F5) |
| FND-05 | Result/AsyncResult/VOs behave | unit | `pnpm --filter api exec jest --ci src/shared/domain` | Wave 0 (F3) |
| FND-06 | boundary rules fire | static + script | `pnpm --filter api lint` (includes `node scripts/lint-boundaries.check.mjs` asserting violations are detected) | Wave 0 (F3) |
| FND-07 | guard rejects term/secret in staged, msg, branch, tree, log, dist | unit + CLI e2e | `pnpm test:guard`; manual proof: staged synthetic term file is rejected by the hook; CI proof: guard job fails on a branch named with a synthetic term only if the secret has it (do NOT use the real term in any branch; test with a temporary extra synthetic term injected via `FORBIDDEN_TERMS` in a local run) | Wave 0 (F2) |

### Sampling Rate
- **Per task commit:** the package's quick jest command (< 30 s).
- **Per wave merge (per feature PR):** full suite command above; CI `quality` + `guard` green.
- **Phase gate:** `main` CI green after all 5 merges, coverage summary from `json-summary` >= 80 in api, web, contracts; `pnpm turbo run lint typecheck test:cov build` clean from a fresh clone.

### Wave 0 Gaps
- [ ] `scripts/check-coverage-thresholds.cjs` + test — FND-02
- [ ] `scripts/guard.cjs`, `guard-core.cjs`, `__tests__/*`, `scripts/jest.config.cjs` — FND-07
- [ ] `apps/api` Jest config + `test/` + health test — FND-03
- [ ] `apps/web` Jest config + `test/setup.ts`, `env.mock.ts`, `file.mock.cjs` — FND-03
- [ ] `packages/contracts` package + Jest config — FND-04, D-17
- [ ] Framework install: see Installation section

## Security Domain

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (no endpoints beyond `/health`) | — |
| V3 Session Management | no | — |
| V4 Access Control | partial | Branch protection; `permissions: contents: read` on workflows |
| V5 Input Validation | yes | Zod schemas in contracts; env-only access to untrusted CI strings |
| V6 Cryptography | no | none hand-rolled |
| V14 Config/Build | yes | Secrets only in Actions secret and ignored local file; `dist/` scan; frozen lockfile |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Script injection via PR title/branch in workflow `run:` | Tampering | Pass via `env:`, never `${{ }}` inside `run:` |
| Secret/brand echoed in CI logs or guard output | Information disclosure | Rule id + redacted path only; `::add-mask::` |
| Third-party action compromise | Tampering | Use official/first-party actions, pin to major tag (optionally commit SHA); `contents: read` only |
| Malicious dependency postinstall | Tampering | pnpm 10 blocks dependency build scripts by default; `onlyBuiltDependencies` allowlist; `--frozen-lockfile` |
| Secret committed in earlier commit | Information disclosure | `history` mode incl. added lines of all refs |
| Weakening of the coverage gate | Tampering | Checker script + branch protection requiring PR |

## Project Constraints (from CLAUDE.md)
- Never write the payment-provider name, evaluator-company name, sandbox keys/URLs or credentials in any versioned file (including `.planning/`); use "payment provider"/"pasarela de pagos". This document complies; hold the same for plans.
- Branch + PR per feature, `feat/<feature>`, conventional commits, merge before the next.
- Stack: React + NestJS only; Redux mandatory; Jest only (no Vitest); `@swc/jest`.
- Coverage >80% in web and api, enforced in CI from phase 1, thresholds never lowered; exclusions only process entry points (`main.ts`, `lambda.ts`, `src/config/env.ts`); never `*.module.ts`/controllers.
- Node 24 everywhere; `engines >=24`; `@types/node@^24`.
- Explicit `@Inject(...)` in Nest constructors; no `emitDecoratorMetadata` reliance; no swc esbuild plugin.
- `import.meta.env` only in `src/config/env.ts`.
- Domain/application must not import Nest, AWS, Zod or contracts; `HttpException` out of domain and application.
- Card PAN/CVC never touch backend or logs (later phases).
- GSD workflow: file edits happen through GSD commands.

## Sources

### Primary (HIGH confidence)
- Local executed experiments this session: Turbo 0-package run; ESLint 10 `no-restricted-imports` per-layer blocks (CLI and `lintText` API); `.cjs` + Jest 30.5.2 + v8 coverage threshold failure; TS 6.0.3 `tsc` on JIT contracts under NodeNext and bundler; Jest 30 + @swc/jest on JIT contracts in node and jsdom.
- `.planning/research/STACK.md` and CLAUDE.md (Jest recipes, versions) and `.planning/research/ARCHITECTURE.md` (Result, layer rules).
- GitHub releases API via `gh api` (checkout v7.0.1, setup-node v7.2.0, pnpm/action-setup v6.1.1, 2026-12-15).
- pnpm/action-setup README (via `gh api`): `version` optional when `packageManager` is set; example with `version: 10`, `cache: true`.
- https://docs.github.com/en/rest/branches/branch-protection - update branch protection body.

### Secondary (MEDIUM)
- npm registry `npm view` for package versions (2026-12-15).

### Tertiary (LOW)
- Behavior of `::add-mask::` with multi-term secrets (training knowledge).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - fixed pins, versions re-confirmed.
- Architecture (CI, Jest, ESLint, contracts under tsc/Jest): HIGH - executed.
- Guard design: MEDIUM - design only; `dist/` false-positive rate unmeasured.
- Vite consumption of contracts: MEDIUM - not executed.
- Pitfalls: HIGH.

**Research date:** 2026-12-15
**Valid until:** 2027-01-14 (30 days; action majors and registry versions move)
