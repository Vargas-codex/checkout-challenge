# Technology Stack

**Project:** Checkout Challenge (mobile-first card checkout SPA + NestJS on Lambda + DynamoDB)
**Researched:** 2026-12-15
**Overall confidence:** HIGH for versions (all checked against the npm registry on 2026-12-15); HIGH for the Jest, Nest, esbuild and Swagger recipes (each one was run in a scratch lab on Node 24.21 / Windows); MEDIUM for CDK wiring and the DynamoDB test strategy (not run end to end).

> Training data is stale for this ecosystem. The big surprise: **NestJS is now v12 (ESM-only packages, native Standard Schema validation, native Zod to OpenAPI)**. `nestjs-zod` and `@asteasolutions/zod-to-openapi` are no longer needed. Everything below was checked against the registry or by running it, not recalled.

## Recommended Stack

### Runtime / tooling baseline

| Technology | Version | Purpose | Why |
|---|---|---|---|
| Node.js | **24.x LTS** (local, CI, Lambda `NODEJS_24_X`) | Everything | `@codegenie/serverless-express@5` declares `engines.node >=24`. Nest 12 needs >=20.19 / >=22.12. CDK exposes `NODEJS_24_X` and `NODEJS_26_X`; stay on 24 (proven). **Bump root `engines` from `>=22` to `>=24`** and add `.nvmrc` = 24. (HIGH) |
| pnpm | 10.34.6 (already set) | Workspaces | Already in the skeleton. |
| TypeScript | 6.0.x (already set) | Types | `@nestjs/swagger@12` peers TS `^5.5 \|\| ^6`; `typescript-eslint@8.76` peers `<6.1`; `ts-jest` also allows `<7`. Nest and Swagger typecheck cleanly under TS 6 with `module/moduleResolution: NodeNext` + `experimentalDecorators` + `emitDecoratorMetadata` + `isolatedModules` (lab-verified). (HIGH) |

### Web (apps/web)

| Technology | Version | Purpose | Why |
|---|---|---|---|
| react / react-dom | 19.3.1 | UI | Current. (HIGH) |
| vite | 8.4.4 | Bundler/dev server | Current major (Rolldown-based). Needs Node `^20.19 \|\| >=22.12`. Lab build OK. (HIGH) |
| @vitejs/plugin-react | 6.3.1 | JSX/Fast Refresh | Peers `vite ^8`. (HIGH) |
| @reduxjs/toolkit | 2.16.0 | State (slices, thunks, listener middleware) | Locked by constraint. Ships CJS + ESM, so it works in Jest with no transform allowlist. (HIGH) |
| react-redux | 9.3.1 | Bindings | Ships CJS. (HIGH) |
| zod | 4.6.7 | Schemas in `packages/contracts` | One version for web and api. Zod 4 implements Standard Schema **and** `~standard.jsonSchema` (`input`/`output` with `target: 'openapi-3.0'`), which Nest 12 Swagger consumes directly. (HIGH, lab-verified) |
| react-hook-form + @hookform/resolvers | 7.93.0 + 7.0.20 | Card and delivery forms | Resolvers peer `zod ^3.25 \|\| ^4` and `react-hook-form ^7.55`. Reuse Zod field schemas and add Luhn/expiry/CVC as `.refine`. Optional: plain controlled inputs and a custom `validate()` is also fine, but RHF avoids re-render churn on card inputs. (MEDIUM) |
| vite-imagetools | 12.0.2 | AVIF/WebP/PNG + `srcset` at build time | Peers `vite >=8`. Lab-verified on Vite 8.4.4: `import pic from './x.png?format=avif;webp;png&w=320;640&as=picture'` emits hashed avif/webp/png variants and an object with `sources` and `img` (`src`, `w`, `h`) that feeds `<picture>`, `width`/`height`, `loading="lazy"` and `decoding="async"`. Needs `sharp` (0.35.6) as devDependency. Covers the 5-point image rubric item. (HIGH) |
| sharp | 0.35.6 | Image engine for imagetools | Native binary. pnpm 10 blocks install scripts by default, so add `sharp` to `pnpm.onlyBuiltDependencies` if its prebuilt binary does not download. (MEDIUM) |

**Routing: do not add a router.** The 5 screens are driven by a persisted Redux `step`/`transactionId`. This satisfies "survive a refresh" with the least code. `react-router@8.5.4` is ESM-only, ships `import.meta.hot` in library code, and **fails under Jest even with a transform allowlist** (lab-verified, `Must use import to load ES Module`). If URLs are wanted later, use `react-router@7.18.7` plus a `TextEncoder`/`TextDecoder` polyfill in Jest `setupFiles` (lab-verified working). (HIGH)

**Persistence: custom listener-middleware persistence, not `redux-persist`.** `redux-persist` 6.0.0 was last released 2019-09; a `7.0.0-beta.2` appeared 2026-10-07, so it is only now being revived and is still a beta. Peer is `redux >4`, so it works with RTK, but adding it brings the serializability-check noise and `PersistGate` for something simple. Write ~40 lines instead: `createListenerMiddleware` subscribed to the allowlisted slices, writing a versioned JSON blob to `sessionStorage` (or `localStorage`) through a `pick()` filter; hydrate through `preloadedState` after validating the blob with a Zod schema. This gives a hard guarantee that the PAN and CVC are never persisted (a unit-testable allowlist), is trivial to cover at 100%, and avoids a beta dependency. (HIGH on the decision, MEDIUM on the exact `7.x` roadmap)

### API (apps/api)

| Technology | Version | Purpose | Why |
|---|---|---|---|
| @nestjs/common, core, platform-express, testing | 12.7.0 | Framework | `latest` dist-tag is 12.7.0. v11 is `legacy` (11.2.13). Build on 12 to get native Standard Schema. All core packages are ESM (`"type": "module"`), consumed from a CJS app through `require(esm)` or transformed in Jest (see Jest recipe). (HIGH) |
| @nestjs/swagger | 12.1.3 | OpenAPI + Swagger UI | Source check of the tarball: `StandardSchemaOpenApiConverter` reads `schema['~standard'].jsonSchema.input/output({target:'openapi-3.0'})`. Request side: `@Body({ schema })` is auto-documented. Response side: `@ApiOkResponse({ standardSchema: Schema })`. No class DTOs, no `@ApiProperty`, no CLI plugin. (HIGH, lab-verified) |
| express (via platform-express) | 5.x | HTTP adapter | Stay on Express. Fastify adds nothing on Lambda and `@codegenie/serverless-express` targets Express-style apps. (HIGH) |
| @codegenie/serverless-express | 5.0.0 | Lambda adapter | Maintained fork of `@vendia/serverless-express` (vendia last 4.12.6). `serverlessExpress({ app: expressInstance })` auto-detects REST v1 / HTTP v2 events. Requires Node >=24. Lab-verified with a Nest 12 app. (HIGH) |
| zod | 4.6.7 | Validation | Same as web, via `@checkout/contracts`. |
| helmet | 9.0.0 | Security headers on the API | Engines `>=22`. Default CSP is compatible with Nest Swagger UI (external scripts, inline `<style>` allowed by Helmet's default `style-src 'unsafe-inline'`). (HIGH) |
| @aws-sdk/client-dynamodb + @aws-sdk/lib-dynamodb | 3.1190.0 | DynamoDB | `DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })` as a module-level singleton (outside the handler, so warm invocations reuse the connection). `TransactWriteCommand` for the reserve/settle logic, `UpdateCommand` with `ConditionExpression` for atomic stock decrement. The Lambda runtime already provides SDK v3, but bundle it for version pinning (see the bundling section). (HIGH) |
| @aws-sdk/client-secrets-manager | 3.1190.0 | Read provider keys at cold start | Fetch once, cache in module scope. Prefer one JSON secret with 3 keys (private, integrity, events) to stay within the free-tier secret count. SSM `SecureString` parameters (`@aws-sdk/client-ssm`) are the free alternative. (MEDIUM) |
| @nestjs/config | 12.1.1 | Env validation | 12.x accepts Standard Schema validators, so validate `process.env` with a Zod schema (no Joi). Optional. A plain `parseEnv(process.env)` function in the composition root is equally fine and simpler to test. (MEDIUM) |
| reflect-metadata | 0.2.2 | Decorator metadata | Required by Nest. |
| rxjs | 7.8.2 | Nest peer | Required by Nest. |

**Validation and OpenAPI: pick native Standard Schema. Do not use `nestjs-zod` or `@asteasolutions/zod-to-openapi`.**
- `nestjs-zod@5.6.0` peers `@nestjs/common ^10 \|\| ^11` and `@nestjs/swagger ^7.4 \|\| ^8 \|\| ^11`, with no Nest 12 or Swagger 12 range. It is redundant now.
- Controller: `create(@Body({ schema: CreateTransactionSchema }) dto: CreateTransactionDto)`; register `app.useGlobalPipes(new StandardSchemaValidationPipe({ errorHttpStatusCode: 422, exceptionFactory }))`. `exceptionFactory(issues)` is where you build the uniform error body (`{ code, message, details[] }`). Option `errorHttpStatusCode` lets you choose 400 vs 422. `exceptionFactory` takes precedence.
- Path/query params use the same `schema` option (`@Param({ schema })`, `@Query({ schema })`).
- Lab result: invalid body returned 400 with Zod messages; the generated OpenAPI 3.0 had `requestBody` and `responses.201` schemas derived from Zod (`format: email`, `minimum`, `required`, and so on).
- Quirk: Zod 4 `z.number().int()` renders `maximum: 9007199254740991`. Harmless; add explicit `.max()` for the quantity to make the docs read well.
- `@Body({ schema })` infers the TS type from the parameter annotation, so use `z.infer<typeof Schema>` as the type and put the types in `packages/contracts`.
- Controllers should consume `Result` from use cases and map it to HTTP in one place (a small `resultToHttp()` helper plus an `ExceptionFilter` for the unexpected). Keep `HttpException` out of the domain and application layers.

**Bundling for Lambda: esbuild through CDK `NodejsFunction`, ESM output.** Lab-verified recipe (esbuild 0.28.2 directly; CDK passes the same options):

| Option | Value | Why |
|---|---|---|
| `runtime` | `Runtime.NODEJS_24_X` | Matches codegenie's engines. |
| `bundling.format` | `OutputFormat.ESM` (handler `index.handler`, output `.mjs`) | Nest 12 internals use `createRequire(import.meta.url)`. A **CJS bundle crashes at load** with `ERR_INVALID_ARG_VALUE ... createRequire` because `import.meta.url` is undefined (lab-verified). |
| `bundling.mainFields` | `['module', 'main']` | Prefer the ESM entries. |
| `bundling.banner` | `import{createRequire as __cr}from'module';const require=__cr(import.meta.url);` | Express and other CJS deps call `require()` for Node built-ins inside an ESM bundle. |
| `bundling.externalModules` | `@nestjs/websockets`, `@nestjs/microservices`, `@nestjs/platform-fastify`, `class-validator`, `class-transformer`, `@fastify/static`, `swagger-ui-dist` | Nest `loadPackage()`s these optionally. They are never imported on our path, but esbuild errors on the unresolved `require` unless they are externalized. |
| `bundling.keepNames` | `true` | **Minify without keepNames mangled class names and produced `operationId: "Ss_create"`** in OpenAPI (lab-verified). Nest also uses class names in logs and DI. |
| `bundling.minify` / `sourceMap` | `true` / `true` | Smaller cold-start parse; set `NODE_OPTIONS=--enable-source-maps` for readable stack traces. |
| `bundling.target` | `node24` | No downleveling. |
| `memorySize` | 1024 MB | More CPU shortens Nest init. Still inside free tier at this traffic. |

- Bundle size is ~2.4 MB minified including Nest, Swagger, Express, Helmet and codegenie. That is fine for cold start. Expect roughly 0.5 to 1 s of cold init for Nest. This is acceptable for a challenge. Mitigations if it matters: bootstrap the Nest app once in module scope with a cached promise, avoid heavy imports, and keep `SwaggerModule.createDocument` out of the hot path (it is lazy, one-time per container).
- **esbuild does not emit `emitDecoratorMetadata`.** Constructor injection by class type (`constructor(private readonly svc: Foo)`) will **fail at runtime in the esbuild bundle** with "Nest can't resolve dependencies". Always inject explicitly: `constructor(@Inject(FooService) private readonly svc: FooService)`, and use `@Inject(PORT_TOKEN)` for ports (needed anyway in a hexagonal layout because ports are interfaces). Enforce this with a unit test that boots the real `AppModule` (it would fail under swc and esbuild alike). Do **not** add an swc esbuild plugin just for metadata.
- Controller param types do not need metadata when `@Body({ schema })` is used.
- Local dev entry: `tsx watch src/main.ts` (tsx 4.23.16, esbuild-based, same no-metadata rule). `@nestjs/cli` is not needed (no `nest build`, no swagger plugin).
- Keep `import.meta` out of anything Jest loads (see below): `lambda.ts` (the only file with `import.meta.url`) is a thin entry that is excluded from coverage and builds on a testable `createApp(options)`.

**Swagger UI served publicly from Lambda (lab-verified through the codegenie handler):**
1. Keep `swagger-ui-dist` external in the bundle. Nest's default asset lookup (`require('swagger-ui-dist/absolute-path.js')`) needs a real filesystem path, which a bundle does not have.
2. During CDK bundling, copy 5 files (`swagger-ui.css`, `swagger-ui-bundle.js`, `swagger-ui-standalone-preset.js`, `favicon-16x16.png`, `favicon-32x32.png`; about 2 MB) from `swagger-ui-dist` next to the handler (`<outdir>/swagger-ui/`).
3. Call `SwaggerModule.setup('docs', app, document, { customSwaggerUiPath: <that dir> })`; compute the dir with `import.meta.url` in `lambda.ts` and pass it into `createApp`. Lab result: `/docs`, `/docs/swagger-ui-bundle.js`, `/docs/swagger-ui-init.js`, `/docs/swagger-ui.css` and `/docs-json` all returned 200.
4. Portable copy step: do the copy with a tiny Node script (`node infra/scripts/copy-swagger-ui.mjs <outdir>`) through `bundling.commandHooks.afterBundling`. Do **not** use `cp` (the developer machine is Windows). `bundling.nodeModules: ['swagger-ui-dist']` is a heavier alternative that runs the package manager at synth time.
5. Public means no authorizer on `/docs*`. The API Gateway stage prefix (`/prod`) affects absolute URLs, so keep `baseUrl`-relative defaults and test through the real `execute-api` URL, not just locally. Publish the final URL in the README.
6. Skip the static `/favicon` binary route issues: if images do not render, set `binaryMediaTypes` on the REST API or drop the favicon files.

### Testing

| Technology | Version | Purpose | Why |
|---|---|---|---|
| jest | 30.5.2 | Test runner (web and api) | Locked by constraint. (HIGH) |
| @swc/jest + @swc/core | 0.2.39 + 1.16.31 | Transformer for **both** web and api | See below. (HIGH, lab-verified both sides) |
| jest-environment-jsdom | 30.5.2 | Web DOM env | Bundles `jsdom ^26.1`. Needs `testEnvironment: 'jsdom'`. (HIGH) |
| @testing-library/react | 16.3.3 | Component tests | Peers `@testing-library/dom ^10`, so install `@testing-library/dom@10.4.2` explicitly (pnpm does not hoist peers). (HIGH) |
| @testing-library/jest-dom | 8.0.0 | Matchers | `vitest` peer is optional. `import '@testing-library/jest-dom'` in the setup file works with Jest 30 and typechecks (`"types": ["jest", "@testing-library/jest-dom"]`). Engines `node >=22`. (HIGH, lab-verified) |
| @testing-library/user-event | 14.6.15 | Interactions | Use `await userEvent.click(...)`. (HIGH) |
| identity-obj-proxy | 3.0.0 | CSS mock | `moduleNameMapper` for `\.css$`. Alternative: a one-line `{}` stub file. (HIGH) |
| supertest + @types/supertest | 7.3.2 + 7.2.1 | HTTP-level API tests | Test against the real Nest app and Standard Schema pipe (status codes 201/400/404/409/422). (HIGH) |
| aws-sdk-client-mock | 4.1.0 | Mock DynamoDB client in adapter tests | Verifies the exact `TransactWrite` and `Update` command inputs (conditions, `ReturnValuesOnConditionCheckFailure`) without a database. Peers `sinon`, `tslib`. (HIGH) |
| @types/jest | 30.0.0 | Types | (HIGH) |

**Why `@swc/jest` and not `ts-jest` or `babel-jest`:**
- TS 6 plus `moduleResolution: NodeNext`/`bundler` is the risky zone for `ts-jest`, which forces `module: commonjs` and so tends to clash with those resolution modes (TS5095/TS5110-style errors). Not run (ts-jest 29.4.15 is installed in the lab but unused), so treat this as a risk argument, not a proven failure. `@swc/jest` never builds a TS program, so tsconfig mode conflicts cannot occur. Type checking stays in the `typecheck` task (`tsc --noEmit`) that Turborepo already runs.
- It is the fastest, it handles TSX and decorators with metadata, and it is Nest's own documented Jest-with-swc setup.
- `babel-jest` needs a Babel preset stack (preset-typescript, decorators plugin) for no gain.
- Coverage with the swc transformer produced correct 100%/threshold behaviour in the web lab. Use `target: 'es2022'` to avoid synthetic downlevel branches that distort branch coverage.

**Web `jest.config.cjs` (lab-verified, all green with thresholds):**
```js
module.exports = {
  testEnvironment: 'jsdom',
  setupFiles: ['<rootDir>/test/polyfills.cjs'],            // only needed if react-router 7 is added later
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],         // import '@testing-library/jest-dom'
  transform: { '^.+\\.[tj]sx?$': ['@swc/jest', {
    jsc: { target: 'es2022', parser: { syntax: 'typescript', tsx: true },
           transform: { react: { runtime: 'automatic' } } },
    module: { type: 'commonjs' } }] },
  transformIgnorePatterns: ['/node_modules/(?!(\\.pnpm)/)'],  // pnpm: allow-list ESM-only packages here by name when needed
  moduleNameMapper: {
    '/config/env$': '<rootDir>/test/env.mock.ts',             // see import.meta.env note
    '\\.(css)$': 'identity-obj-proxy',
    '\\.(png|jpe?g|webp|avif|svg)(\\?.*)?$': '<rootDir>/test/file.mock.cjs',
  },
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/main.tsx', '!src/config/env.ts'],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
};
```
- **`import.meta.env`:** `import.meta` is a syntax error in the CJS output Jest runs. Confine all reads of `import.meta.env` to a single module, `src/config/env.ts`, and map it to a test stub with `moduleNameMapper` (above). Exclude that one file from coverage and test the pure parsing function that lives elsewhere. Do not scatter `import.meta.env` across the app. (HIGH, lab-verified)
- **Image imports with imagetools queries** (`?format=avif;webp&as=picture`) resolve to objects, so the asset stub must export a matching shape (`{ sources: {}, img: { src: 'stub.png', w: 1, h: 1 } }`), not a bare string. Add the `vite-imagetools/client` types.
- The matcher `\\.pnpm` in `transformIgnorePatterns` is needed because pnpm paths contain `/node_modules/.pnpm/<pkg>/node_modules/<pkg>/`. Ignore-by-default stays correct for ordinary CJS packages (RTK, react-redux, Zod, React).
- Web: Jest 30's jsdom env needs no `TextEncoder` polyfill unless react-router 7 is added.

**API `jest.config.cjs` (lab-verified green, no flags):**
```js
const swc = ['@swc/jest', { jsc: { target: 'es2022',
  parser: { syntax: 'typescript', decorators: true },
  transform: { legacyDecorator: true, decoratorMetadata: true } },
  module: { type: 'commonjs' } }];
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': swc, '^.+\\.m?js$': ['@swc/jest', { module: { type: 'commonjs' } }] },
  // Nest 12 core packages are ESM-only: transform them to CJS (works on any Node >=20, no experimental flags).
  transformIgnorePatterns: ['/node_modules/(?!(\\.pnpm|@nestjs|load-esm|@standard-schema)/)'],
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },   // only if source uses NodeNext-style .js specifiers
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/lambda.ts', '!src/**/*.module.ts'],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
};
```
- **Nest 12 plus Jest gotcha (HIGH, lab-verified):** with a plain config, Jest 30 fails with `Must use import to load ES Module .../@nestjs/core/index.js`. The migration guide says Jest can load them natively on Node >=24.9, but in the lab that **only worked with `NODE_OPTIONS=--experimental-vm-modules`** (prints an experimental warning). The `transformIgnorePatterns` allowlist above works with no flag and on older Nodes. Prefer it. It is a little slower on the first (uncached) run (3.2 s vs 1.4 s in the lab); Jest caches thereafter. The flag approach is the fallback.
- With `require(esm)` loading, `jest.mock()` does not apply to ESM files. With the allowlist transform, `@nestjs/*` becomes CJS, so `jest.mock` and `overrideProvider` both behave normally.
- Do not exclude `*.module.ts` or controllers to game the number. Excluding only the process entry points (`main.ts`, `lambda.ts`) is honest. Thresholds are enforced from phase 1 and never lowered. Run `jest --coverage` in CI with `--ci`, and use `coverageReporters: ['text-summary', 'lcov', 'json-summary']` to feed the README tables.
- Workspace package consumption: `packages/contracts` is imported as TS source by `exports` pointing at `src/index.ts` (just-in-time package). Vite, esbuild and swc/Jest all compile it. Workspace symlinks resolve outside `node_modules`, so Jest transforms them without extra config. If contracts uses NodeNext `.js` specifiers, keep the `moduleNameMapper` above in both Jest configs. (MEDIUM; verify in the first phase)

**DynamoDB testing approach (MEDIUM):**
1. **Unit tests (counted in coverage):** use cases tested with in-memory fake adapters for the ports (fast, deterministic, no AWS). The DynamoDB adapter is tested with `aws-sdk-client-mock` asserting command inputs and mapping `ConditionalCheckFailedException` and `TransactionCanceledException` (inspect `CancellationReasons`) to domain errors.
2. **Integration tests (outside the coverage gate, separate `jest --selectProjects integration` or a `test:int` script):** run against **DynamoDB Local** (`amazon/dynamodb-local` Docker image, as a GitHub Actions `services:` container and in a local `docker-compose.yml`) to prove the real conditional/transactional semantics (no oversell under concurrent `Promise.all` reservations). Real semantics are what the "never oversell" claim rests on, so at least one such test is worth having.
3. Not recommended: `@shelf/jest-dynamodb` 4.0.3 (needs the Java DynamoDB Local jar installed by a postinstall step, awkward on Windows and CI) and `dynalite` 4.0.0 (last modified 2025-09, an approximation of DynamoDB, with its transaction semantics unverified). `testcontainers`/`@testcontainers/localstack` 12.2.3 would add weight for no benefit over a CI service container.

### Infrastructure (infra/)

| Technology | Version | Purpose | Why |
|---|---|---|---|
| aws-cdk-lib | 2.279.0 | IaC library | Current. Includes `Runtime.NODEJS_24_X`. (HIGH) |
| aws-cdk (CLI) | 2.1150.0 | `cdk synth/deploy` | The CLI has an independent version scheme, so the numbers differ by design. Engines `node >=22`. (HIGH) |
| constructs | 10.8.1 | CDK peer | (HIGH) |
| esbuild | 0.28.2 | Local bundling for `NodejsFunction` | **Install it as a devDependency of `infra`** so CDK bundles locally and never needs Docker. (HIGH) |
| @types/aws-lambda | 8.10.165 | Handler event types | Types only. |

CDK constructs to use (names from the `aws-cdk-lib` API, not exercised end to end): `s3.Bucket` (block public access, enforce SSL), `cloudfront.Distribution` with `origins.S3BucketOrigin.withOriginAccessControl(bucket)` (OAC; the older OAI is deprecated), `ResponseHeadersPolicy` with `securityHeadersBehavior` (CSP, HSTS, `X-Content-Type-Options`, frame options, referrer policy; `Permissions-Policy` through `customHeadersBehavior`), SPA error responses 403/404 to `/index.html`, `s3deploy.BucketDeployment` for the `dist/` upload plus CloudFront invalidation, `lambdaNodejs.NodejsFunction`, `apigateway.RestApi` with `LambdaIntegration` (proxy), stage-level `throttlingRateLimit`/`throttlingBurstLimit` for the rate-limit item, `dynamodb.TableV2` or `Table` with `BillingMode.PAY_PER_REQUEST`, and `secretsmanager.Secret` (or SSM `StringParameter`) created out-of-band so keys never enter the repo. Pass only the secret ARN/name to the Lambda and grant `grantRead`.

**Architecture note for the infra phase (a decision for the architecture file, flagged here because it changes the stack):** putting the API behind the same CloudFront distribution at `/api/*` (origin path to API Gateway) removes the CORS and circular-dependency problem (the web build needs the API URL; the API CORS needs the CloudFront domain), makes `connect-src 'self'` possible, and removes the `/prod` stage prefix from public URLs. The project currently assumes two origins with restricted CORS. Either works. Two origins needs a two-pass deploy or an SSM parameter handoff. (MEDIUM)

### Supporting libraries

| Library | Version | Purpose | When to use |
|---|---|---|---|
| tsx | 4.23.16 | Local API dev runner | `tsx watch src/main.ts`. (esbuild-based, no decorator metadata; see the `@Inject` rule.) |
| @types/node | 26.6.12 (or `^24` to match the runtime) | Node types | Prefer matching the Lambda runtime major (`@types/node@^24`) to avoid using APIs the runtime lacks. (MEDIUM) |
| @types/react, @types/react-dom | 19.3.4, 19.3.0 | React types | Peers of RTL. |
| eslint-plugin-react-hooks | 7.1.1 | Hooks rules | Peers include ESLint `^10`. (HIGH) |
| eslint-plugin-react-refresh | 0.5.8 | HMR safety | Optional. |
| eslint-plugin-jsx-a11y | 6.10.2 | A11y lint | **Peers stop at ESLint `^9`**, so with ESLint 10 pnpm reports a peer warning. Likely works, but unverified. Either allow it via `pnpm.peerDependencyRules.allowedVersions` or rely on RTL role queries instead. (LOW) |
| globals | 17.15.0 | ESLint flat-config globals | For node, browser and jest env blocks. |
| cross-env | 10.1.0 | Only if the `--experimental-vm-modules` fallback is needed | Otherwise unnecessary. |
| @aws-lambda-powertools/logger | 2.37.0 | Structured JSON logs | Optional. A tiny custom logger port is enough and keeps card data out by construction. Do not log request bodies. (LOW) |
| ulid / node:crypto `randomUUID` | 3.0.2 / built-in | Transaction reference and IDs | Prefer `crypto.randomUUID()` behind an `IdGenerator` port. No dependency. |
| node:crypto | built-in | SHA-256 integrity signature, webhook checksum, `timingSafeEqual` | No library needed. |

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| Nest version | 12.7.0 | 11.2.13 (`legacy`) | Would force `nestjs-zod` and `class-validator` era patterns, and gives up native Zod to OpenAPI. Nest 12 is the current line. The only price is the Jest ESM allowlist, which is solved. |
| Zod to Nest + OpenAPI | Native Standard Schema (`@Body({ schema })`, `standardSchema`) | `nestjs-zod` 5.6.0 | No Nest 12 / Swagger 12 peer range. Redundant. |
| Zod to Nest + OpenAPI | Native | `@asteasolutions/zod-to-openapi` 9.3.0 | Second schema registry and extra code to maintain. Native conversion already runs on the schema you validate with. |
| Jest transformer | `@swc/jest` | `ts-jest` 29.4.15 | Builds a TS program and forces `module: commonjs`, which conflicts with NodeNext/bundler modes in TS 6. Slower. Fine at runtime, but a source of config friction. |
| Jest transformer | `@swc/jest` | `babel-jest` 30.5.2 | More config (preset-typescript, decorators plugin), slower, no benefit. |
| Test runner | Jest 30 | Vitest | Forbidden by the rubric. Nest 12's own scaffolds default to Vitest for ESM projects; do not follow that default. |
| Lambda adapter | `@codegenie/serverless-express` 5.0.0 | `@vendia/serverless-express` 4.12.6 | Unmaintained fork lineage. Codegenie is the successor. |
| Lambda adapter | `@codegenie/serverless-express` | `@fastify/aws-lambda` 6.4.2 + `@nestjs/platform-fastify` | Different HTTP adapter. No benefit for this load. Swagger would need `@fastify/static`. |
| Bundler | esbuild via `NodejsFunction` | `tsc` + zip `node_modules` | Much larger package and slower cold start. |
| Bundler | esbuild ESM | esbuild CJS | CJS bundle breaks Nest 12 at load (`import.meta.url`). Verified. |
| Persistence | Custom listener middleware | `redux-persist` 6.0.0 (2019) / 7.0.0-beta.2 | Stale stable, and only a beta revival. A small allowlist you own makes the "never persist PAN/CVC" claim provable. |
| Routing | None (Redux `step`) | `react-router` 8.5.4 | ESM-only with `import.meta.hot`; breaks Jest. 7.18.7 works with a polyfill if URLs are needed. |
| Images | `vite-imagetools` 12.0.2 | `vite-plugin-image-optimizer` 2.0.3 | Optimizer only recompresses existing files. It does not emit AVIF/WebP variants or `srcset` widths. Use imagetools. |
| Swagger UI source | Bundled from `swagger-ui-dist` copied into the Lambda asset | CDN `customJs`/`customCssUrl` | Needs CSP loosening on the API and a third-party dependency at runtime. |
| DB tests | Fakes + `aws-sdk-client-mock` + DynamoDB Local container | `@shelf/jest-dynamodb`, `dynalite` | Java jar / emulation fidelity concerns. |
| Rate limiting | API Gateway stage throttling (+ usage plan) | `@nestjs/throttler` 6.8.0 | In-memory counters on Lambda are per container and meaningless. The gateway is the right layer. Peers include Nest 12, so adding it is harmless, but it would not provide a real limit. |
| API type | REST API (v1) | HTTP API (v2) | The project fixed REST API. HTTP API is cheaper and has simpler routing; either works with the same adapter. Keep REST unless there is a reason to change. |

## Installation

```bash
# Root (already present): turbo, typescript, eslint, prettier, husky, commitlint

# packages/contracts
pnpm --filter @checkout/contracts add zod@4.6.7

# apps/api
pnpm --filter api add @nestjs/common@12.7.0 @nestjs/core@12.7.0 @nestjs/platform-express@12.7.0 \
  @nestjs/swagger@12.1.3 @codegenie/serverless-express@5.0.0 helmet@9.0.0 \
  @aws-sdk/client-dynamodb@3.1190.0 @aws-sdk/lib-dynamodb@3.1190.0 \
  @aws-sdk/client-secrets-manager@3.1190.0 reflect-metadata@0.2.2 rxjs@7.8.2 zod@4.6.7
pnpm --filter api add -D jest@30.5.2 @swc/jest@0.2.39 @swc/core@1.16.31 @types/jest@30.0.0 \
  @nestjs/testing@12.7.0 supertest@7.3.2 @types/supertest@7.2.1 @types/express@5.0.6 \
  aws-sdk-client-mock@4.1.0 tsx@4.23.16 @types/aws-lambda@8.10.165 swagger-ui-dist@5.35.0

# apps/web
pnpm --filter web add react@19.3.1 react-dom@19.3.1 @reduxjs/toolkit@2.16.0 react-redux@9.3.1 \
  zod@4.6.7 react-hook-form@7.93.0 @hookform/resolvers@7.0.20
pnpm --filter web add -D vite@8.4.4 @vitejs/plugin-react@6.3.1 vite-imagetools@12.0.2 sharp@0.35.6 \
  @types/react@19.3.4 @types/react-dom@19.3.0 \
  jest@30.5.2 jest-environment-jsdom@30.5.2 @swc/jest@0.2.39 @swc/core@1.16.31 @types/jest@30.0.0 \
  @testing-library/react@16.3.3 @testing-library/dom@10.4.2 @testing-library/jest-dom@8.0.0 \
  @testing-library/user-event@14.6.15 identity-obj-proxy@3.0.0 eslint-plugin-react-hooks@7.1.1

# infra
pnpm --filter infra add aws-cdk-lib@2.279.0 constructs@10.8.1
pnpm --filter infra add -D aws-cdk@2.1150.0 esbuild@0.28.2 @types/aws-lambda@8.10.165
```

Notes: pin `swagger-ui-dist` to whatever `@nestjs/swagger@12.1.3` depends on (it declares `5.35.0`; registry latest is 5.36.0, so use 5.35.0 to avoid two copies); `sharp` may need `pnpm.onlyBuiltDependencies`; `@swc/core` also ships a native binary.

## Sources

- npm registry, queried on 2026-12-15 for every version above (`npm view <pkg> version/peerDependencies/engines/time`). HIGH.
- NestJS v11 to v12 migration guide, https://docs.nestjs.com/migration-guide: ESM packages, `schema` option on `@Body/@Query/@Param/@RawBody`, `StandardSchemaValidationPipe`, Jest needs Node >=24.9 for `require(esm)`, Lambda disables `require(esm)` by default, Vitest default for new ESM projects. HIGH.
- Jest ECMAScript modules docs, https://jestjs.io/docs/ecmascript-modules ("require() of ESM" on Node 24.9+; `jest.mock` does not apply to ESM files). HIGH. In the lab the flag `--experimental-vm-modules` was still needed.
- `@nestjs/swagger@12.1.3` tarball source (`standard-schema-openapi.converter.js`, `ApiResponse` `standardSchema` option, `customSwaggerUiPath`, `standardSchemaConverter` fallback option). HIGH.
- `@nestjs/common@12.7.0` type declarations for `StandardSchemaValidationPipe` options. HIGH.
- Scratch-lab experiments run on Node 24.21.0 / Windows 11 (not in the repo): Nest 12 + Zod 4 + Swagger + Helmet + esbuild ESM bundle through the codegenie handler; Jest 30 with swc for node and jsdom; Vite 8 + imagetools build. HIGH for what they show, and no deployed-Lambda run yet.
- InfoQ and community articles on Nest 12 (search results; used only to cross-check the migration guide). LOW.

## Confidence by area

| Area | Level | Notes |
|---|---|---|
| Versions | HIGH | Registry-verified 2026-12-15. |
| Jest web and api recipes | HIGH | Both executed. |
| Nest 12 plus Zod plus Swagger | HIGH | Executed, source inspected. |
| esbuild/Lambda bundle | HIGH locally, MEDIUM on AWS | Not yet run on a real Lambda. Verify the cold start and `/docs` through the real API Gateway URL in the deploy phase. |
| CDK construct choices | MEDIUM | API names from memory of `aws-cdk-lib`; confirm against the construct docs when writing infra. |
| DynamoDB test strategy | MEDIUM | Standard approach; the integration tier is a recommendation. |
| `eslint-plugin-jsx-a11y` with ESLint 10 | LOW | Peer range stops at ESLint 9. |
