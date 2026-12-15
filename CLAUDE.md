<!-- GSD:project-start source:PROJECT.md -->

## Project

**Checkout Challenge**

SPA mobile-first para comprar un producto con tarjeta de crédito a través de una pasarela de pagos externa (siempre en ambiente sandbox). El cliente ve el catálogo y el stock, ingresa tarjeta y datos de entrega, revisa un resumen con tarifas, paga y ve el resultado, y vuelve al producto con el stock actualizado. Es la solución a un reto técnico FullStack de un proceso de selección: la evalúa un equipo de ingeniería con una rúbrica de puntos.

**Core Value:** El flujo de checkout de 5 pantallas funciona de punta a punta **desplegado en AWS**: cobra con la pasarela sandbox, refleja el estado final real, nunca sobrevende stock y sobrevive a un refresco de página, con cobertura >80% en front y back.

### Constraints

- **Confidencialidad (REGLA DURA)**: el nombre de la empresa evaluadora y el de la pasarela NUNCA aparecen en ningún archivo, commit, rama, PR ni en el nombre del repo. Usar "payment provider"/"pasarela de pagos". El pre-commit lo bloquea.
- **Secretos (REGLA DURA)**: llaves, URLs del sandbox y credenciales nunca en archivos versionados (incluido `.planning/`). Solo en `.env` (ignorado) y AWS Secrets Manager/SSM. Siempre sandbox.
- **Historial (REGLA DURA)**: rama + PR por feature (lo recomienda la spec): cada plan GSD es una feature, con rama `feat/<feature>`, PR a `main` y merge antes de empezar la siguiente; commits convencionales y progresivos. Un repo sin historial se anula por fraude.
- **Stack (REGLA DURA)**: React (front) y NestJS (back), únicamente. Redux obligatorio. Jest obligatorio en ambos, no Vitest.
- **Cobertura**: >80% en front y back, forzada en CI desde la fase 1 (los umbrales nunca se bajan para pasar).
- **Mobile-first**: viewport mínimo de referencia iPhone SE (750×1334 físicos = 375×667 CSS px); nada se sale de la UI.
- **Costo**: AWS free tier; serverless (Lambda + DynamoDB on-demand), sin VPC ni NAT.
- **Datos de tarjeta**: el PAN completo y el CVC nunca tocan el backend, el storage ni los logs; solo el token de la pasarela, la marca y los últimos 4.

<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->

## Technology Stack

## Recommended Stack

### Runtime / tooling baseline

| Technology | Version                                        | Purpose    | Why                                                                                                                                                                                                                                                                                                     |
| ---------- | ---------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js    | **24.x LTS** (local, CI, Lambda `NODEJS_24_X`) | Everything | `@codegenie/serverless-express@5` declares `engines.node >=24`. Nest 12 needs >=20.19 / >=22.12. CDK exposes `NODEJS_24_X` and `NODEJS_26_X`; stay on 24 (proven). **Bump root `engines` from `>=22` to `>=24`** and add `.nvmrc` = 24. (HIGH)                                                          |
| pnpm       | 10.34.6 (already set)                          | Workspaces | Already in the skeleton.                                                                                                                                                                                                                                                                                |
| TypeScript | 6.0.x (already set)                            | Types      | `@nestjs/swagger@12` peers TS `^5.5 \|\| ^6`; `typescript-eslint@8.76` peers `<6.1`; `ts-jest` also allows `<7`. Nest and Swagger typecheck cleanly under TS 6 with `module/moduleResolution: NodeNext` + `experimentalDecorators` + `emitDecoratorMetadata` + `isolatedModules` (lab-verified). (HIGH) |

### Web (apps/web)

| Technology                            | Version         | Purpose                                     | Why                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------- | --------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| react / react-dom                     | 19.3.1          | UI                                          | Current. (HIGH)                                                                                                                                                                                                                                                                                                                                                                           |
| vite                                  | 8.4.4           | Bundler/dev server                          | Current major (Rolldown-based). Needs Node `^20.19 \|\| >=22.12`. Lab build OK. (HIGH)                                                                                                                                                                                                                                                                                                    |
| @vitejs/plugin-react                  | 6.3.1           | JSX/Fast Refresh                            | Peers `vite ^8`. (HIGH)                                                                                                                                                                                                                                                                                                                                                                   |
| @reduxjs/toolkit                      | 2.16.0          | State (slices, thunks, listener middleware) | Locked by constraint. Ships CJS + ESM, so it works in Jest with no transform allowlist. (HIGH)                                                                                                                                                                                                                                                                                            |
| react-redux                           | 9.3.1           | Bindings                                    | Ships CJS. (HIGH)                                                                                                                                                                                                                                                                                                                                                                         |
| zod                                   | 4.6.7           | Schemas in `packages/contracts`             | One version for web and api. Zod 4 implements Standard Schema **and** `~standard.jsonSchema` (`input`/`output` with `target: 'openapi-3.0'`), which Nest 12 Swagger consumes directly. (HIGH, lab-verified)                                                                                                                                                                               |
| react-hook-form + @hookform/resolvers | 7.93.0 + 7.0.20 | Card and delivery forms                     | Resolvers peer `zod ^3.25 \|\| ^4` and `react-hook-form ^7.55`. Reuse Zod field schemas and add Luhn/expiry/CVC as `.refine`. Optional: plain controlled inputs and a custom `validate()` is also fine, but RHF avoids re-render churn on card inputs. (MEDIUM)                                                                                                                           |
| vite-imagetools                       | 12.0.2          | AVIF/WebP/PNG + `srcset` at build time      | Peers `vite >=8`. Lab-verified on Vite 8.4.4: `import pic from './x.png?format=avif;webp;png&w=320;640&as=picture'` emits hashed avif/webp/png variants and an object with `sources` and `img` (`src`, `w`, `h`) that feeds `<picture>`, `width`/`height`, `loading="lazy"` and `decoding="async"`. Needs `sharp` (0.35.6) as devDependency. Covers the 5-point image rubric item. (HIGH) |
| sharp                                 | 0.35.6          | Image engine for imagetools                 | Native binary. pnpm 10 blocks install scripts by default, so add `sharp` to `pnpm.onlyBuiltDependencies` if its prebuilt binary does not download. (MEDIUM)                                                                                                                                                                                                                               |

### API (apps/api)

| Technology                                       | Version  | Purpose                          | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------ | -------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| @nestjs/common, core, platform-express, testing  | 12.7.0   | Framework                        | `latest` dist-tag is 12.7.0. v11 is `legacy` (11.2.13). Build on 12 to get native Standard Schema. All core packages are ESM (`"type": "module"`), consumed from a CJS app through `require(esm)` or transformed in Jest (see Jest recipe). (HIGH)                                                                                                                                                                                                    |
| @nestjs/swagger                                  | 12.1.3   | OpenAPI + Swagger UI             | Source check of the tarball: `StandardSchemaOpenApiConverter` reads `schema['~standard'].jsonSchema.input/output({target:'openapi-3.0'})`. Request side: `@Body({ schema })` is auto-documented. Response side: `@ApiOkResponse({ standardSchema: Schema })`. No class DTOs, no `@ApiProperty`, no CLI plugin. (HIGH, lab-verified)                                                                                                                   |
| express (via platform-express)                   | 5.x      | HTTP adapter                     | Stay on Express. Fastify adds nothing on Lambda and `@codegenie/serverless-express` targets Express-style apps. (HIGH)                                                                                                                                                                                                                                                                                                                                |
| @codegenie/serverless-express                    | 5.0.0    | Lambda adapter                   | Maintained fork of `@vendia/serverless-express` (vendia last 4.12.6). `serverlessExpress({ app: expressInstance })` auto-detects REST v1 / HTTP v2 events. Requires Node >=24. Lab-verified with a Nest 12 app. (HIGH)                                                                                                                                                                                                                                |
| zod                                              | 4.6.7    | Validation                       | Same as web, via `@checkout/contracts`.                                                                                                                                                                                                                                                                                                                                                                                                               |
| helmet                                           | 9.0.0    | Security headers on the API      | Engines `>=22`. Default CSP is compatible with Nest Swagger UI (external scripts, inline `<style>` allowed by Helmet's default `style-src 'unsafe-inline'`). (HIGH)                                                                                                                                                                                                                                                                                   |
| @aws-sdk/client-dynamodb + @aws-sdk/lib-dynamodb | 3.1190.0 | DynamoDB                         | `DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })` as a module-level singleton (outside the handler, so warm invocations reuse the connection). `TransactWriteCommand` for the reserve/settle logic, `UpdateCommand` with `ConditionExpression` for atomic stock decrement. The Lambda runtime already provides SDK v3, but bundle it for version pinning (see the bundling section). (HIGH) |
| @aws-sdk/client-secrets-manager                  | 3.1190.0 | Read provider keys at cold start | Fetch once, cache in module scope. Prefer one JSON secret with 3 keys (private, integrity, events) to stay within the free-tier secret count. SSM `SecureString` parameters (`@aws-sdk/client-ssm`) are the free alternative. (MEDIUM)                                                                                                                                                                                                                |
| @nestjs/config                                   | 12.1.1   | Env validation                   | 12.x accepts Standard Schema validators, so validate `process.env` with a Zod schema (no Joi). Optional. A plain `parseEnv(process.env)` function in the composition root is equally fine and simpler to test. (MEDIUM)                                                                                                                                                                                                                               |
| reflect-metadata                                 | 0.2.2    | Decorator metadata               | Required by Nest.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| rxjs                                             | 7.8.2    | Nest peer                        | Required by Nest.                                                                                                                                                                                                                                                                                                                                                                                                                                     |

- `nestjs-zod@5.6.0` peers `@nestjs/common ^10 \|\| ^11` and `@nestjs/swagger ^7.4 \|\| ^8 \|\| ^11`, with no Nest 12 or Swagger 12 range. It is redundant now.
- Controller: `create(@Body({ schema: CreateTransactionSchema }) dto: CreateTransactionDto)`; register `app.useGlobalPipes(new StandardSchemaValidationPipe({ errorHttpStatusCode: 422, exceptionFactory }))`. `exceptionFactory(issues)` is where you build the uniform error body (`{ code, message, details[] }`). Option `errorHttpStatusCode` lets you choose 400 vs 422. `exceptionFactory` takes precedence.
- Path/query params use the same `schema` option (`@Param({ schema })`, `@Query({ schema })`).
- Lab result: invalid body returned 400 with Zod messages; the generated OpenAPI 3.0 had `requestBody` and `responses.201` schemas derived from Zod (`format: email`, `minimum`, `required`, and so on).
- Quirk: Zod 4 `z.number().int()` renders `maximum: 9007199254740991`. Harmless; add explicit `.max()` for the quantity to make the docs read well.
- `@Body({ schema })` infers the TS type from the parameter annotation, so use `z.infer<typeof Schema>` as the type and put the types in `packages/contracts`.
- Controllers should consume `Result` from use cases and map it to HTTP in one place (a small `resultToHttp()` helper plus an `ExceptionFilter` for the unexpected). Keep `HttpException` out of the domain and application layers.
  | Option                          | Value                                                                                                                                                   | Why                                                                                                                                                                                            |
  | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `runtime`                       | `Runtime.NODEJS_24_X`                                                                                                                                   | Matches codegenie's engines.                                                                                                                                                                   |
  | `bundling.format`               | `OutputFormat.ESM` (handler `index.handler`, output `.mjs`)                                                                                             | Nest 12 internals use `createRequire(import.meta.url)`. A **CJS bundle crashes at load** with `ERR_INVALID_ARG_VALUE ... createRequire` because `import.meta.url` is undefined (lab-verified). |
  | `bundling.mainFields`           | `['module', 'main']`                                                                                                                                    | Prefer the ESM entries.                                                                                                                                                                        |
  | `bundling.banner`               | `import{createRequire as __cr}from'module';const require=__cr(import.meta.url);`                                                                        | Express and other CJS deps call `require()` for Node built-ins inside an ESM bundle.                                                                                                           |
  | `bundling.externalModules`      | `@nestjs/websockets`, `@nestjs/microservices`, `@nestjs/platform-fastify`, `class-validator`, `class-transformer`, `@fastify/static`, `swagger-ui-dist` | Nest `loadPackage()`s these optionally. They are never imported on our path, but esbuild errors on the unresolved `require` unless they are externalized.                                      |
  | `bundling.keepNames`            | `true`                                                                                                                                                  | **Minify without keepNames mangled class names and produced `operationId: "Ss_create"`** in OpenAPI (lab-verified). Nest also uses class names in logs and DI.                                 |
  | `bundling.minify` / `sourceMap` | `true` / `true`                                                                                                                                         | Smaller cold-start parse; set `NODE_OPTIONS=--enable-source-maps` for readable stack traces.                                                                                                   |
  | `bundling.target`               | `node24`                                                                                                                                                | No downleveling.                                                                                                                                                                               |
  | `memorySize`                    | 1024 MB                                                                                                                                                 | More CPU shortens Nest init. Still inside free tier at this traffic.                                                                                                                           |
- Bundle size is ~2.4 MB minified including Nest, Swagger, Express, Helmet and codegenie. That is fine for cold start. Expect roughly 0.5 to 1 s of cold init for Nest. This is acceptable for a challenge. Mitigations if it matters: bootstrap the Nest app once in module scope with a cached promise, avoid heavy imports, and keep `SwaggerModule.createDocument` out of the hot path (it is lazy, one-time per container).
- **esbuild does not emit `emitDecoratorMetadata`.** Constructor injection by class type (`constructor(private readonly svc: Foo)`) will **fail at runtime in the esbuild bundle** with "Nest can't resolve dependencies". Always inject explicitly: `constructor(@Inject(FooService) private readonly svc: FooService)`, and use `@Inject(PORT_TOKEN)` for ports (needed anyway in a hexagonal layout because ports are interfaces). Enforce this with a unit test that boots the real `AppModule` (it would fail under swc and esbuild alike). Do **not** add an swc esbuild plugin just for metadata.
- Controller param types do not need metadata when `@Body({ schema })` is used.
- Local dev entry: `tsx watch src/main.ts` (tsx 4.23.16, esbuild-based, same no-metadata rule). `@nestjs/cli` is not needed (no `nest build`, no swagger plugin).
- Keep `import.meta` out of anything Jest loads (see below): `lambda.ts` (the only file with `import.meta.url`) is a thin entry that is excluded from coverage and builds on a testable `createApp(options)`.

### Testing

| Technology                   | Version          | Purpose                               | Why                                                                                                                                                                                                               |
| ---------------------------- | ---------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| jest                         | 30.5.2           | Test runner (web and api)             | Locked by constraint. (HIGH)                                                                                                                                                                                      |
| @swc/jest + @swc/core        | 0.2.39 + 1.16.31 | Transformer for **both** web and api  | See below. (HIGH, lab-verified both sides)                                                                                                                                                                        |
| jest-environment-jsdom       | 30.5.2           | Web DOM env                           | Bundles `jsdom ^26.1`. Needs `testEnvironment: 'jsdom'`. (HIGH)                                                                                                                                                   |
| @testing-library/react       | 16.3.3           | Component tests                       | Peers `@testing-library/dom ^10`, so install `@testing-library/dom@10.4.2` explicitly (pnpm does not hoist peers). (HIGH)                                                                                         |
| @testing-library/jest-dom    | 8.0.0            | Matchers                              | `vitest` peer is optional. `import '@testing-library/jest-dom'` in the setup file works with Jest 30 and typechecks (`"types": ["jest", "@testing-library/jest-dom"]`). Engines `node >=22`. (HIGH, lab-verified) |
| @testing-library/user-event  | 14.6.15          | Interactions                          | Use `await userEvent.click(...)`. (HIGH)                                                                                                                                                                          |
| identity-obj-proxy           | 3.0.0            | CSS mock                              | `moduleNameMapper` for `\.css$`. Alternative: a one-line `{}` stub file. (HIGH)                                                                                                                                   |
| supertest + @types/supertest | 7.3.2 + 7.2.1    | HTTP-level API tests                  | Test against the real Nest app and Standard Schema pipe (status codes 201/400/404/409/422). (HIGH)                                                                                                                |
| aws-sdk-client-mock          | 4.1.0            | Mock DynamoDB client in adapter tests | Verifies the exact `TransactWrite` and `Update` command inputs (conditions, `ReturnValuesOnConditionCheckFailure`) without a database. Peers `sinon`, `tslib`. (HIGH)                                             |
| @types/jest                  | 30.0.0           | Types                                 | (HIGH)                                                                                                                                                                                                            |

- TS 6 plus `moduleResolution: NodeNext`/`bundler` is the risky zone for `ts-jest`, which forces `module: commonjs` and so tends to clash with those resolution modes (TS5095/TS5110-style errors). Not run (ts-jest 29.4.15 is installed in the lab but unused), so treat this as a risk argument, not a proven failure. `@swc/jest` never builds a TS program, so tsconfig mode conflicts cannot occur. Type checking stays in the `typecheck` task (`tsc --noEmit`) that Turborepo already runs.
- It is the fastest, it handles TSX and decorators with metadata, and it is Nest's own documented Jest-with-swc setup.
- `babel-jest` needs a Babel preset stack (preset-typescript, decorators plugin) for no gain.
- Coverage with the swc transformer produced correct 100%/threshold behaviour in the web lab. Use `target: 'es2022'` to avoid synthetic downlevel branches that distort branch coverage.
- **`import.meta.env`:** `import.meta` is a syntax error in the CJS output Jest runs. Confine all reads of `import.meta.env` to a single module, `src/config/env.ts`, and map it to a test stub with `moduleNameMapper` (above). Exclude that one file from coverage and test the pure parsing function that lives elsewhere. Do not scatter `import.meta.env` across the app. (HIGH, lab-verified)
- **Image imports with imagetools queries** (`?format=avif;webp&as=picture`) resolve to objects, so the asset stub must export a matching shape (`{ sources: {}, img: { src: 'stub.png', w: 1, h: 1 } }`), not a bare string. Add the `vite-imagetools/client` types.
- The matcher `\\.pnpm` in `transformIgnorePatterns` is needed because pnpm paths contain `/node_modules/.pnpm/<pkg>/node_modules/<pkg>/`. Ignore-by-default stays correct for ordinary CJS packages (RTK, react-redux, Zod, React).
- Web: Jest 30's jsdom env needs no `TextEncoder` polyfill unless react-router 7 is added.
- **Nest 12 plus Jest gotcha (HIGH, lab-verified):** with a plain config, Jest 30 fails with `Must use import to load ES Module .../@nestjs/core/index.js`. The migration guide says Jest can load them natively on Node >=24.9, but in the lab that **only worked with `NODE_OPTIONS=--experimental-vm-modules`** (prints an experimental warning). The `transformIgnorePatterns` allowlist above works with no flag and on older Nodes. Prefer it. It is a little slower on the first (uncached) run (3.2 s vs 1.4 s in the lab); Jest caches thereafter. The flag approach is the fallback.
- With `require(esm)` loading, `jest.mock()` does not apply to ESM files. With the allowlist transform, `@nestjs/*` becomes CJS, so `jest.mock` and `overrideProvider` both behave normally.
- Do not exclude `*.module.ts` or controllers to game the number. Excluding only the process entry points (`main.ts`, `lambda.ts`) is honest. Thresholds are enforced from phase 1 and never lowered. Run `jest --coverage` in CI with `--ci`, and use `coverageReporters: ['text-summary', 'lcov', 'json-summary']` to feed the README tables.
- Workspace package consumption: `packages/contracts` is imported as TS source by `exports` pointing at `src/index.ts` (just-in-time package). Vite, esbuild and swc/Jest all compile it. Workspace symlinks resolve outside `node_modules`, so Jest transforms them without extra config. If contracts uses NodeNext `.js` specifiers, keep the `moduleNameMapper` above in both Jest configs. (MEDIUM; verify in the first phase)

### Infrastructure (infra/)

| Technology        | Version  | Purpose                             | Why                                                                                                     |
| ----------------- | -------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| aws-cdk-lib       | 2.279.0  | IaC library                         | Current. Includes `Runtime.NODEJS_24_X`. (HIGH)                                                         |
| aws-cdk (CLI)     | 2.1150.0 | `cdk synth/deploy`                  | The CLI has an independent version scheme, so the numbers differ by design. Engines `node >=22`. (HIGH) |
| constructs        | 10.8.1   | CDK peer                            | (HIGH)                                                                                                  |
| esbuild           | 0.28.2   | Local bundling for `NodejsFunction` | **Install it as a devDependency of `infra`** so CDK bundles locally and never needs Docker. (HIGH)      |
| @types/aws-lambda | 8.10.165 | Handler event types                 | Types only.                                                                                             |

### Supporting libraries

| Library                         | Version                                 | Purpose                                                          | When to use                                                                                                                                                                                                           |
| ------------------------------- | --------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tsx                             | 4.23.16                                 | Local API dev runner                                             | `tsx watch src/main.ts`. (esbuild-based, no decorator metadata; see the `@Inject` rule.)                                                                                                                              |
| @types/node                     | 26.6.12 (or `^24` to match the runtime) | Node types                                                       | Prefer matching the Lambda runtime major (`@types/node@^24`) to avoid using APIs the runtime lacks. (MEDIUM)                                                                                                          |
| @types/react, @types/react-dom  | 19.3.4, 19.3.0                          | React types                                                      | Peers of RTL.                                                                                                                                                                                                         |
| eslint-plugin-react-hooks       | 7.1.1                                   | Hooks rules                                                      | Peers include ESLint `^10`. (HIGH)                                                                                                                                                                                    |
| eslint-plugin-react-refresh     | 0.5.8                                   | HMR safety                                                       | Optional.                                                                                                                                                                                                             |
| eslint-plugin-jsx-a11y          | 6.10.2                                  | A11y lint                                                        | **Peers stop at ESLint `^9`**, so with ESLint 10 pnpm reports a peer warning. Likely works, but unverified. Either allow it via `pnpm.peerDependencyRules.allowedVersions` or rely on RTL role queries instead. (LOW) |
| globals                         | 17.15.0                                 | ESLint flat-config globals                                       | For node, browser and jest env blocks.                                                                                                                                                                                |
| cross-env                       | 10.1.0                                  | Only if the `--experimental-vm-modules` fallback is needed       | Otherwise unnecessary.                                                                                                                                                                                                |
| @aws-lambda-powertools/logger   | 2.37.0                                  | Structured JSON logs                                             | Optional. A tiny custom logger port is enough and keeps card data out by construction. Do not log request bodies. (LOW)                                                                                               |
| ulid / node:crypto `randomUUID` | 3.0.2 / built-in                        | Transaction reference and IDs                                    | Prefer `crypto.randomUUID()` behind an `IdGenerator` port. No dependency.                                                                                                                                             |
| node:crypto                     | built-in                                | SHA-256 integrity signature, webhook checksum, `timingSafeEqual` | No library needed.                                                                                                                                                                                                    |

## Alternatives Considered

| Category              | Recommended                                                    | Alternative                                              | Why Not                                                                                                                                                                                  |
| --------------------- | -------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nest version          | 12.7.0                                                         | 11.2.13 (`legacy`)                                       | Would force `nestjs-zod` and `class-validator` era patterns, and gives up native Zod to OpenAPI. Nest 12 is the current line. The only price is the Jest ESM allowlist, which is solved. |
| Zod to Nest + OpenAPI | Native Standard Schema (`@Body({ schema })`, `standardSchema`) | `nestjs-zod` 5.6.0                                       | No Nest 12 / Swagger 12 peer range. Redundant.                                                                                                                                           |
| Zod to Nest + OpenAPI | Native                                                         | `@asteasolutions/zod-to-openapi` 9.3.0                   | Second schema registry and extra code to maintain. Native conversion already runs on the schema you validate with.                                                                       |
| Jest transformer      | `@swc/jest`                                                    | `ts-jest` 29.4.15                                        | Builds a TS program and forces `module: commonjs`, which conflicts with NodeNext/bundler modes in TS 6. Slower. Fine at runtime, but a source of config friction.                        |
| Jest transformer      | `@swc/jest`                                                    | `babel-jest` 30.5.2                                      | More config (preset-typescript, decorators plugin), slower, no benefit.                                                                                                                  |
| Test runner           | Jest 30                                                        | Vitest                                                   | Forbidden by the rubric. Nest 12's own scaffolds default to Vitest for ESM projects; do not follow that default.                                                                         |
| Lambda adapter        | `@codegenie/serverless-express` 5.0.0                          | `@vendia/serverless-express` 4.12.6                      | Unmaintained fork lineage. Codegenie is the successor.                                                                                                                                   |
| Lambda adapter        | `@codegenie/serverless-express`                                | `@fastify/aws-lambda` 6.4.2 + `@nestjs/platform-fastify` | Different HTTP adapter. No benefit for this load. Swagger would need `@fastify/static`.                                                                                                  |
| Bundler               | esbuild via `NodejsFunction`                                   | `tsc` + zip `node_modules`                               | Much larger package and slower cold start.                                                                                                                                               |
| Bundler               | esbuild ESM                                                    | esbuild CJS                                              | CJS bundle breaks Nest 12 at load (`import.meta.url`). Verified.                                                                                                                         |
| Persistence           | Custom listener middleware                                     | `redux-persist` 6.0.0 (2019) / 7.0.0-beta.2              | Stale stable, and only a beta revival. A small allowlist you own makes the "never persist PAN/CVC" claim provable.                                                                       |
| Routing               | None (Redux `step`)                                            | `react-router` 8.5.4                                     | ESM-only with `import.meta.hot`; breaks Jest. 7.18.7 works with a polyfill if URLs are needed.                                                                                           |
| Images                | `vite-imagetools` 12.0.2                                       | `vite-plugin-image-optimizer` 2.0.3                      | Optimizer only recompresses existing files. It does not emit AVIF/WebP variants or `srcset` widths. Use imagetools.                                                                      |
| Swagger UI source     | Bundled from `swagger-ui-dist` copied into the Lambda asset    | CDN `customJs`/`customCssUrl`                            | Needs CSP loosening on the API and a third-party dependency at runtime.                                                                                                                  |
| DB tests              | Fakes + `aws-sdk-client-mock` + DynamoDB Local container       | `@shelf/jest-dynamodb`, `dynalite`                       | Java jar / emulation fidelity concerns.                                                                                                                                                  |
| Rate limiting         | API Gateway stage throttling (+ usage plan)                    | `@nestjs/throttler` 6.8.0                                | In-memory counters on Lambda are per container and meaningless. The gateway is the right layer. Peers include Nest 12, so adding it is harmless, but it would not provide a real limit.  |
| API type              | REST API (v1)                                                  | HTTP API (v2)                                            | The project fixed REST API. HTTP API is cheaper and has simpler routing; either works with the same adapter. Keep REST unless there is a reason to change.                               |

## Installation

# Root (already present): turbo, typescript, eslint, prettier, husky, commitlint

# packages/contracts

# apps/api

# apps/web

# infra

## Sources

- npm registry, queried on 2026-12-15 for every version above (`npm view <pkg> version/peerDependencies/engines/time`). HIGH.
- NestJS v11 to v12 migration guide, https://docs.nestjs.com/migration-guide: ESM packages, `schema` option on `@Body/@Query/@Param/@RawBody`, `StandardSchemaValidationPipe`, Jest needs Node >=24.9 for `require(esm)`, Lambda disables `require(esm)` by default, Vitest default for new ESM projects. HIGH.
- Jest ECMAScript modules docs, https://jestjs.io/docs/ecmascript-modules ("require() of ESM" on Node 24.9+; `jest.mock` does not apply to ESM files). HIGH. In the lab the flag `--experimental-vm-modules` was still needed.
- `@nestjs/swagger@12.1.3` tarball source (`standard-schema-openapi.converter.js`, `ApiResponse` `standardSchema` option, `customSwaggerUiPath`, `standardSchemaConverter` fallback option). HIGH.
- `@nestjs/common@12.7.0` type declarations for `StandardSchemaValidationPipe` options. HIGH.
- Scratch-lab experiments run on Node 24.21.0 / Windows 11 (not in the repo): Nest 12 + Zod 4 + Swagger + Helmet + esbuild ESM bundle through the codegenie handler; Jest 30 with swc for node and jsdom; Vite 8 + imagetools build. HIGH for what they show, and no deployed-Lambda run yet.
- InfoQ and community articles on Nest 12 (search results; used only to cross-check the migration guide). LOW.

## Confidence by area

| Area                                    | Level                       | Notes                                                                                                                 |
| --------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Versions                                | HIGH                        | Registry-verified 2026-12-15.                                                                                         |
| Jest web and api recipes                | HIGH                        | Both executed.                                                                                                        |
| Nest 12 plus Zod plus Swagger           | HIGH                        | Executed, source inspected.                                                                                           |
| esbuild/Lambda bundle                   | HIGH locally, MEDIUM on AWS | Not yet run on a real Lambda. Verify the cold start and `/docs` through the real API Gateway URL in the deploy phase. |
| CDK construct choices                   | MEDIUM                      | API names from memory of `aws-cdk-lib`; confirm against the construct docs when writing infra.                        |
| DynamoDB test strategy                  | MEDIUM                      | Standard approach; the integration tier is a recommendation.                                                          |
| `eslint-plugin-jsx-a11y` with ESLint 10 | LOW                         | Peer range stops at ESLint 9.                                                                                         |

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:

- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.

<!-- GSD:profile-end -->
