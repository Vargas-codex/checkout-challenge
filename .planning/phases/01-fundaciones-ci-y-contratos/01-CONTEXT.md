# Phase 1: Fundaciones, CI y contratos - Context

**Gathered:** 2026-12-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Base estricta del monorepo antes de cualquier lógica de negocio: Node 24 alineado, CI en GitHub Actions que falla si la cobertura baja de 80% (4 métricas) en `apps/web` y `apps/api`, Jest + `@swc/jest` funcionando en ambas apps con tests reales, `packages/contracts` (Zod) consumido por web y api, kernel `Result`/`AsyncResult` y value objects `Money`/`Email`/`Quantity` en la api, reglas de ESLint de capas hexagonales, y guards de nombres prohibidos y secretos en hooks locales y CI.

Requisitos: FND-01 … FND-07. No incluye casos de uso, adaptadores DynamoDB, endpoints de negocio ni UI de catálogo (fases 2+).

</domain>

<decisions>
## Implementation Decisions

### Kernel (Result y value objects)
- **D-01:** `Result`/`AsyncResult` viven **solo en la api**: `apps/api/src/shared/domain/`. No hay paquete `kernel` compartido; el front no usa ROP (el bonus ROP es del back; RTK maneja errores en thunks).
- **D-02:** `Money`, `Email` y `Quantity` son value objects del **dominio de la api**. El front valida forma con los esquemas Zod de `contracts`; las invariantes de dominio solo viven en el back (separación de ARCHITECTURE.md).
- **D-03:** Errores de dominio como **uniones discriminadas** de objetos planos (`{ kind: 'QuantityOutOfRange', min, max }`), sin clases ni `instanceof`; se mapean después con un `switch` exhaustivo (el mapper HTTP es de la fase 3).
- Forma de `Result`/`AsyncResult` ya definida en `.planning/research/ARCHITECTURE.md` (Ok/Err, map, flatMap, mapErr, tap, match; `AsyncResult` PromiseLike con `recover`). `Money` en centavos enteros seguros, moneda `COP`.

### Guards de nombres prohibidos y secretos
- **D-04:** Los términos prohibidos (nombre de la pasarela **y** de la empresa evaluadora) **no se versionan** en ninguna forma: en CI vienen de un secret de GitHub Actions (p. ej. `FORBIDDEN_TERMS`); en local, de un archivo ignorado por git (p. ej. `.guard-terms`, agregado a `.gitignore`). El patrón ofuscado actual de `.husky/pre-commit` **se elimina del árbol**.
- **D-05:** El historial existente **no se reescribe** (el repo ya es público; el patrón ofuscado no es el nombre literal). Solo se quita del árbol.
- **D-06:** Si falta el archivo local de términos, el guard local **avisa y continúa** (sigue corriendo las reglas de secretos). CI, que siempre tiene el secret, es la barrera real.
- **D-07:** Herramienta: **script propio en Node sin dependencias** (p. ej. `scripts/guard.mjs`), una sola fuente de reglas, multiplataforma (Windows/Git Bash y Linux), testeable con Jest. No se usa gitleaks ni greps de shell.
- **D-08:** Puntos de ejecución del guard: pre-commit (contenido y nombres staged), commit-msg (mensaje), **pre-push** (nombre de rama: términos prohibidos y convención `feat|fix|docs|chore|...`/`<slug>`), y CI (árbol completo, `git log --all` incluyendo mensajes, `github.head_ref`, título del PR, y búsqueda de patrones de secretos en `dist/` tras el build).
- **D-09:** Reglas de secretos: prefijos de llaves del sandbox de la pasarela (privada, pública, integridad, eventos) definidos de forma genérica, host del sandbox, hex largos; con allowlist explícita para `.env.example` (solo nombres/placeholders) y lockfile si hace falta.

### Corte en features y scaffold
- **D-10:** La fase 1 se parte en **5 features**, cada una rama `feat/<feature>` + PR a `main`, mergeada antes de la siguiente, en este **orden**:
  1. **toolchain + CI base**: `engines >=24`, `.nvmrc` (ya existe con 24), `@types/node@^24`, workflow de GitHub Actions, protección de rama.
  2. **guards**: script Node + hooks (pre-commit, commit-msg, pre-push) + job `guard` en CI + secret de Actions.
  3. **api**: scaffold Nest mínimo + Jest (receta allowlist ESM de STACK.md) + kernel `Result`/`AsyncResult` + `Money`/`Email`/`Quantity` + reglas ESLint de capas.
  4. **web**: scaffold Vite + React + store Redux vacío + Jest jsdom.
  5. **contracts**: `packages/contracts` con esquemas Zod, consumido y probado desde web y api.
- **D-11:** Scaffold de **api**: `AppModule`, un `createApp(options)` testeable, `main.ts` (entrada local con tsx, excluida de cobertura) y `GET /health` probado con supertest. Valida desde ya Nest 12 + Jest ESM y la regla de `@Inject` explícito. Sin lógica de negocio ni `lambda.ts` (llega en fase 3).
- **D-12:** Scaffold de **web**: `main.tsx`, `App`, `configureStore` (sin slices de dominio aún), `src/config/env.ts` (único lector de `import.meta.env`, mapeado a stub en Jest y excluido de cobertura), `tokens.css` base, y un test de RTL que renderiza `App` con el store.
- **D-13:** "Umbral desde el primer PR": `coverageThreshold` de 80 en statements/branches/functions/lines vive en el `jest.config` de **cada** paquete desde su primer commit. El CI corre `test:cov` de lo que exista y además tiene un paso que **falla si `apps/web` o `apps/api` existen sin umbral o con umbral < 80**.

### CI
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Alcance y requisitos
- `.planning/ROADMAP.md` §Phase 1 — goal y success criteria de la fase
- `.planning/REQUIREMENTS.md` §Fundaciones y calidad (FND-01 … FND-07)
- `.planning/PROJECT.md` §Constraints — reglas duras (confidencialidad, secretos, historial, stack, cobertura)
- `CLAUDE.md` — stack fijado con versiones, recetas de Jest (swc, allowlist ESM de Nest, stub de `import.meta.env`, mocks de assets), reglas de cobertura

### Diseño técnico
- `.planning/research/STACK.md` — versiones y recetas de Jest web/api verificadas en laboratorio
- `.planning/research/ARCHITECTURE.md` — estructura de carpetas, `Result`/`AsyncResult`, `Money`/`Email`/`Quantity`, reglas de capas, rol de `packages/contracts`
- `.planning/research/PITFALLS.md` §13 (fuga de marca/secretos), §29 (secretos en el bundle), checklist final — qué debe atrapar el guard
- `.planning/research/SUMMARY.md` §Phase 1 — qué entrega la fase y riesgo de consumo de contracts por Jest (CJS) y Vite (ESM)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `package.json` raíz: scripts Turbo (`build`, `lint`, `typecheck`, `test`, `test:cov`), Husky, lint-staged, commitlint ya instalados. `engines.node` aún `>=22` → subir a `>=24`.
- `turbo.json`: tareas ya definidas, `test:cov` con output `coverage/**`.
- `tsconfig.base.json`: TS estricto, `NodeNext`, `isolatedModules`, `noUncheckedIndexedAccess`.
- `eslint.config.mjs`: flat config raíz con typescript-eslint y prettier; cada app la extiende.
- `.husky/pre-commit` (grep de marca ofuscado + lint-staged) y `.husky/commit-msg` (commitlint): se reemplazan/extienden con el guard Node.
- `.nvmrc` ya contiene `24`. `.env.example` solo con nombres y placeholders.

### Established Patterns
- pnpm workspaces: `apps/*`, `packages/*`, `infra`. Directorios `apps/`, `packages/`, `infra/` existen pero vacíos.
- Commits convencionales; ramas por feature con PR (ver memoria del proyecto); identidad git con email noreply.
- `.github/workflows/` existe y está vacío.

### Integration Points
- CI nuevo en `.github/workflows/`.
- Hooks en `.husky/` (agregar `pre-push`).
- `.gitignore` debe sumar el archivo local de términos.

</code_context>

<specifics>
## Specific Ideas

- El guard no debe contener ni revelar los términos prohibidos en ningún archivo versionado, mensaje de error ni log de CI (enmascarar el secret).
- El paso de CI que verifica umbrales protege contra que alguien baje `coverageThreshold` para pasar.
- Excluir de cobertura solo los entry points de proceso (`main.ts`, `src/config/env.ts`); nunca módulos ni controllers.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 01-fundaciones-ci-y-contratos*
*Context gathered: 2026-12-15*
