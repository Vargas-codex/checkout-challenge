# Pitfalls Research

**Domain:** Card-payment checkout (React SPA + NestJS on Lambda + DynamoDB + CDK) against a payment provider sandbox, built as a scored hiring challenge
**Researched:** 2026-12-15
**Confidence:** MEDIUM. The webhook checksum and retry policy were verified against the provider's public docs. The signature concatenation, acceptance-token and polling items come from the provider's documented behavior as I know it plus general AWS/NestJS/Jest experience, so re-check them against the docs in the phase that builds each one. They are flagged "(verify)" where it matters.

Phase names used below are placeholders for the roadmap. P1 = foundation/CI/contracts. P2 = API core (domain, DynamoDB, stock). P3 = provider integration. P4 = web flow. P5 = infra/deploy. P6 = security/hardening. P7 = docs/polish.

---

## Critical Pitfalls

### 1. Wrong integrity signature (order, cents, currency, expiration)

**What goes wrong:** The provider rejects the transaction with a signature error. Or the code signs `amount` in pesos but sends cents, or the reverse.
**Why it happens:** The concatenation is positional with no separators: `reference + amount_in_cents + currency + [expiration_time] + integrity_secret`, then SHA256 hex (verify the exact order in the docs). Common mistakes:
- Inserting separators.
- Signing with a different `reference` than the one sent.
- Signing a float.
- Including `expiration_time` in the signature but not in the body, or the reverse.
- Using the events secret instead of the integrity secret.
- Hashing with HMAC instead of a plain SHA256 of the concatenation.

**How to avoid:**
- Build one pure function `buildIntegritySignature({reference, amountInCents, currency, expiration?, secret})` in the provider adapter.
- Take integer cents as a branded type (`Cents`) so pesos cannot be passed by accident.
- Unit-test it against the docs' worked example.
- Derive amount, currency and reference for the body and the signature from the same object.

**Warning signs:** A 422 whose message mentions signature. A signature that works for amount 1000000 but not for 1500050. An "invalid amount" error.
**Phase:** P3.

### 2. Amount in cents and currency mistakes (COP)

**What goes wrong:** Charges 100x too little or too much. Amounts below the provider's minimum are rejected. Sandbox accepts a value that the totals shown to the user do not match.
**Why it happens:** COP is sent as `amount_in_cents` (pesos x 100). Floating-point math on prices and fees. The front computes the total and the back trusts it.
**How to avoid:**
- Store prices as integer cents (or integer pesos plus a single `toCents` boundary).
- Recompute the total on the server (product x qty + base fee + delivery fee).
- Put a minimum-amount check in the domain (verify the current minimum in the docs).
- Never accept `amount` from the client in `POST /transactions`.
- Show the same formatted number in the backdrop summary and on the final screen. Use `Intl.NumberFormat('es-CO', {currency:'COP', maximumFractionDigits:0})`.

**Warning signs:** Totals with decimals. Tests that use `0.1 + 0.2`-style values. A client DTO that has a `total` field.
**Phase:** P2 (domain money type), P3 (adapter).

### 3. Acceptance tokens: two of them, short-lived, fetched from the wrong place

**What goes wrong:** The transaction is rejected because a token is missing or expired. The code fetches one token and caches it forever. Or only the terms token is sent when the personal-data token is also required (verify). Or the token is fetched in the browser but the user never actually saw or accepted the terms.
**Why it happens:** Both tokens come from the merchant endpoint (public key), they carry an expiry, and each has a permalink the user must be able to read.
**How to avoid:**
- Fetch both tokens fresh at the moment of creating the transaction, or cache them for a short time with `expires_at` honored.
- Show real links plus a checkbox in the modal (UX and legal), and send the acceptance only if the user ticked it.
- Decide where the fetch happens (the project plan says the backend gets the token after PENDING). If the user must consent in the UI, the front must at least display the permalink. Fetch the permalinks via the API, or fail closed if consent is missing.
- Map the "expired token" error to a retry that re-fetches once, not an infinite loop.

**Warning signs:** Intermittent failures that start about a day after deploy. A module-level `let cachedToken`. Lambda warm containers that reuse a stale token.
**Phase:** P3 (backend), P4 (consent UI).

### 4. Sandbox/base URL mix-ups and key confusion

**What goes wrong:** The public key (`pub_test_...`) is sent to a production URL, or the reverse. The private key ends up in the browser. The integrity secret is confused with the events secret. The sandbox URL ends up in committed code (a hard-rule violation).
**Why it happens:** There are four different secrets (public, private, integrity, events), the base URL has multiple environments, and they all look like opaque strings.
**How to avoid:**
- One typed config module that reads env vars (`PROVIDER_BASE_URL`, `PROVIDER_PUBLIC_KEY`, `PROVIDER_PRIVATE_KEY`, `PROVIDER_INTEGRITY_SECRET`, `PROVIDER_EVENTS_SECRET`). Validate it at boot with Zod and fail fast.
- Assert that the key prefix matches the environment (test vs prod) and refuse to start otherwise.
- The front gets only `VITE_PROVIDER_PUBLIC_KEY` and `VITE_PROVIDER_API_URL`.
- Placeholders only in `.env.example`.
- `.planning/` is versioned too, so no real values there either.

**Warning signs:** `grep -r "pub_" .` or `prv_` in git. A `VITE_` variable named PRIVATE/SECRET/INTEGRITY. A 401 from the provider that "fixes itself" when you swap keys.
**Phase:** P1 (config and gitignore), P3.

### 5. The shared test account: touching the dashboard

**What goes wrong:** The candidate logs into the shared merchant dashboard, changes settings (event URL, keys), and breaks or pollutes other candidates' runs. Or the plan depends on a webhook URL that can only be set in that dashboard.
**Why it happens:** The provider configures the events URL per environment in the merchant dashboard. The account is shared and the brief says to use API keys only.
**How to avoid:**
- Treat the webhook as a secondary, optional path. Polling through `GET /transactions/:id` must be fully sufficient for the flow to work end to end, and it is the path the demo relies on.
- Build and unit-test the webhook endpoint with synthetic signed payloads (compute the checksum in the test with a test secret).
- In the README, say that the webhook is implemented and tested but registering its URL needs dashboard access that the shared account does not allow.
- Do not ask for or store dashboard credentials anywhere.

**Warning signs:** The roadmap has a task "configure webhook URL in dashboard". The happy path only works if the webhook arrives.
**Phase:** P3 (decide the polling-first design), P7 (README wording).

### 6. Webhook checksum computed wrong, or body parsed before verification

**What goes wrong:** Valid events are rejected, or forged events are accepted.
**Why it happens:** The checksum is SHA256 of the values listed in `signature.properties` (dotted paths into `data`, in the order listed) + `timestamp` + events secret. Verified in the provider docs. Mistakes:
- Hardcoding the property list instead of reading it from each event.
- Concatenating the property names instead of the values.
- Forgetting the timestamp.
- Using `===` instead of `crypto.timingSafeEqual`.
- Using a number that was reformatted by JSON parsing.
- Trusting the `checksum` inside the body without recomputing it. The header `X-Event-Checksum` can be compared too.
- No replay protection.

**How to avoid:**
- A pure `verifyEventChecksum(event, secret)` function with a resolver for dotted paths and `timingSafeEqual`.
- Reject on mismatch with 401 or 403, and log without the payload.
- Return 200 quickly on any valid event, including duplicates. The provider retries on non-200 up to 3 times over 24 hours (30 min, 3 h, 24 h), so a 5xx on a transient DynamoDB error is acceptable but an error on a duplicate is not.
- Ignore events whose transaction is unknown to us (return 200).
- Re-fetch the transaction from the provider API before applying the outcome if you want defense in depth.
- Make the handler idempotent (see Pitfall 8).

**Warning signs:** No test with a tampered payload. The verification function takes a hardcoded list of fields.
**Phase:** P3.

### 7. Stock oversell and orphaned reservations

**What goes wrong:** Two concurrent buyers both get the last unit. Or stock is decremented, the provider call fails, and the stock is never given back (PENDING forever).
**Why it happens:**
- Read-then-write (`GetItem`, check `stock >= qty`, `PutItem`) is not atomic.
- The reservation and the PENDING transaction are written separately.
- The provider call is made after the reservation, and an exception leaves the reservation orphaned.
- A Lambda timeout or crash between steps.

**How to avoid:**
- Use a single `TransactWriteItems`:
  - `Update product SET stock = stock - :q` with `ConditionExpression: stock >= :q`.
  - `Put transaction (PENDING)` with `attribute_not_exists(pk)`.
- Map `TransactionCanceledException` with `ConditionalCheckFailed` to 409, not 500. Inspect `CancellationReasons`.
- If the provider call fails synchronously (network or 5xx), release the reservation in a compensating `TransactWrite` and mark the transaction ERROR.
- Add a TTL or `reservedUntil` plus a sweeper (a scheduled Lambda via EventBridge, or lazy release inside `GET /transactions/:id` when the PENDING is older than N minutes). Pick one and document it.
- Add a concurrency test with `Promise.all` against DynamoDB Local or a faithful fake that honors conditions.

**Warning signs:** Any `get` followed by `put` on stock. Stock that drifts down over repeated declines. PENDING transactions with no provider id.
**Phase:** P2 (reservation), P3 (compensation and expiry).

### 8. Non-idempotent outcome handler (poll + webhook race)

**What goes wrong:** APPROVED is applied twice (two deliveries created). Or a decline releases the stock twice, so stock goes above the original. Or an APPROVED transaction is later overwritten by a stale DECLINED.
**Why it happens:** Three triggers (polling thread, webhook, retries) call the same outcome logic concurrently.
**How to avoid:**
- Do the transition as a conditional write: `SET status = :final ... ConditionExpression: status = :pending`, in the same `TransactWrite` as the stock release or the delivery creation.
- If the condition fails, read the transaction and return its current state as success (this is the idempotent path).
- Use a deterministic delivery id (derived from the transaction id) with `attribute_not_exists`.
- Terminal states are never left. Test the matrix: approved x approved, declined x declined, approved x declined, concurrent.

**Warning signs:** Outcome logic that reads status in JS and then writes. A `deliveries` table with duplicates per transaction.
**Phase:** P2 (domain and conditional writes), P3 (wired to both triggers).

### 9. Non-idempotent reference and retry duplicates

**What goes wrong:** A retried `POST /transactions` (double click, network retry, refresh) creates two charges or collides on the provider's unique `reference`.
**Why it happens:** `reference` is unique per merchant at the provider. `Date.now()` or `Math.random()` give collisions or non-reproducible values.
**How to avoid:**
- Generate the reference server-side from a ULID/UUID created once with the PENDING row and persisted before calling the provider.
- Accept an `Idempotency-Key` header from the client (generated when the modal opens). Store it with a conditional put and return the existing transaction on replay with the same payload.
- Disable the Pay button while a request is in flight.
- If the provider returns a "reference already used" error, look up and return the existing transaction instead of generating a new one.

**Warning signs:** A reference built from timestamps only. Two rows after a double click.
**Phase:** P2/P3, P4 (button state).

### 10. Polling: cadence, terminal states, and refresh recovery

**What goes wrong:** Polling forever, hammering the API, or stopping on a non-terminal state. A refresh loses the pending transaction. A PENDING that never resolves leaves the user on a spinner.
**Why it happens:** The provider statuses are PENDING, APPROVED, DECLINED, VOIDED, ERROR (verify). Only PENDING is non-terminal. Sandbox card transactions usually resolve within seconds but not always.
**How to avoid:**
- Poll `GET /transactions/:id` with backoff (for example 1s, 2s, 3s, then 5s) and an overall cap (for example 2 minutes), then show "still processing, we'll update it" with a manual refresh button.
- Stop on any state other than PENDING. Do not treat unknown strings as terminal. Map them through a Zod enum and fail visibly.
- Cancel the timer on unmount and avoid overlapping requests (await before scheduling the next).
- Persist only `{transactionId, status}` in Redux, and on rehydrate with PENDING resume polling.
- Each `GET` should be cheap. Calling the provider on every poll is fine in sandbox but keep a short server-side guard (for example skip the provider call if `updatedAt` is under 1 s old) and watch the 429 throttle.
- Never make a Lambda wait for the final state (API Gateway cuts at 29 s).

**Warning signs:** `setInterval` with no cleanup. A reducer with `status === 'APPROVED' || ...` as an incomplete list. Network tab showing a request every 200 ms.
**Phase:** P4 (client), P3 (server).

### 11. Sandbox test card behavior misread

**What goes wrong:** The author thinks the code is broken when a test card gives a surprising result. Or the demo uses real-looking numbers. Or a test depends on a card number that is not documented.
**Why it happens:** Sandbox outcomes are deterministic by documented test card (one approves, one declines, others may produce errors). Behavior is sandbox-only and can change.
**How to avoid:**
- Document only the public test numbers from the provider docs in the README, labeled "sandbox only".
- Test each branch (APPROVED, DECLINED, ERROR) with a mocked adapter in unit tests, and keep one manual smoke checklist for the real sandbox.
- Never put a real PAN in fixtures, screenshots or the README.

**Warning signs:** The only test of DECLINED is manual.
**Phase:** P3, P7.

### 12. Private key, PAN or CVC leaking to the browser, storage or logs

**What goes wrong:** PCI-scope violation, and the evaluators notice. Examples: the private key in a `VITE_` var, the PAN in Redux state visible in Redux DevTools, `redux-persist` writing the card form to localStorage, the PAN in an error logged by the API, a Sentry-style breadcrumb, a form field `name` that triggers browser autofill storage.
**Why it happens:** The card form state lives in a slice "for convenience" and persist is configured with no whitelist.
**How to avoid:**
- Keep PAN/CVC/expiry in local component state (or uncontrolled refs). Clear them right after tokenization, success or failure.
- Redux and persist only hold `{token, brand, last4}`.
- Configure persist with a `whitelist` (not a blacklist), and add a test asserting that the persisted JSON contains no 13-19 digit run and no `cvc`.
- Disable Redux DevTools state serialization for the card slice in production builds.
- Use correct `autocomplete` attributes (`cc-number`, `cc-exp`, `cc-csc`, `cc-name`).
- On the API, the request DTO has no PAN/CVC fields and uses `whitelist` and `forbidNonWhitelisted` validation, so a leak is a 400.
- Add a log-redaction test.
- Add a CI grep step for the private key variable names in `apps/web`.

**Warning signs:** The `localStorage` content of the running app. A Redux state diff containing `number`. `console.log(form)`.
**Phase:** P4 (primary), P1 (persist helper and grep guard).

### 13. Brand/secret leakage into git history

**What goes wrong:** The provider's or company's name, or a key or sandbox URL, is committed once (a comment, a package name, a Swagger description, `.planning` notes, CDK construct IDs, an npm dependency name or domain, a README link, a commit message, a branch name). Removing it in a later commit leaves it in history, which is grounds for disqualification.
**Why it happens:** The pre-commit hook checks staged files but not commit messages, branch names, PR titles, generated files, lockfiles or binary assets. Dependencies and URLs can also contain the name.
**How to avoid:**
- Extend the guard to commit-msg (commitlint custom rule), to branch names, and to CI (grep the whole tree and `git log --all` with a case-insensitive pattern kept in a CI secret or a non-obvious local file).
- Do not install any provider SDK or package whose name contains the brand. Use `fetch`.
- Do not paste provider doc URLs in code, README or comments. Describe them as "the provider's public docs".
- Check `pnpm-lock.yaml`, Swagger examples, test fixtures, error messages and CDK asset names.
- Before every push, run the guard against the full diff.
- If it leaks before the first push, rewrite locally (`git rebase`/`git commit --amend`, or `git filter-repo --replace-text`) before anything is pushed.
- If it leaks after pushing: stop, rewrite history with `git filter-repo`, force-push, delete and recreate the remote repo if there are PRs or forks that retain the objects (GitHub keeps PR refs), and rotate any key.
- Easiest prevention: keep PRs small and read each diff before pushing.

**Warning signs:** The guard script is not in CI. A new directory or file not covered by the guard globs.
**Phase:** P1 (extend the guard immediately), then every phase.

---

## Moderate Pitfalls

### 14. NestJS on Lambda: bundling with esbuild

**What goes wrong:** The deployed Lambda fails with `Cannot find module '@nestjs/microservices'` (or `class-transformer`, `class-validator`, `@nestjs/websockets`, `cache-manager`), or DI breaks (undefined dependencies) because decorator metadata is gone.
**Why it happens:** esbuild does not emit `design:paramtypes` (`emitDecoratorMetadata`), and Nest loads optional packages lazily via `require` in try/catch.
**How to avoid:**
- Use `NodejsFunction` bundling with `externalModules: ['@nestjs/microservices','@nestjs/websockets','class-transformer/storage', 'cache-manager']`, or prefer explicit `@Inject(TOKEN)` everywhere (also fits the hexagonal ports, which are interfaces and need tokens anyway) so metadata is not needed.
- If metadata is needed, bundle with an esbuild plugin that uses SWC (`@swc/core`) or compile with `tsc` first and bundle the JS.
- Set `keepNames: true` if any code relies on class names.
- Smoke-test the bundle locally (`node dist/lambda.js` through a simple event invocation or `sam local`) in CI.
- With Zod in `contracts`, avoid `class-validator` altogether (fewer optional deps).

**Warning signs:** It works under `nest start` and fails after `cdk deploy`. Provider `undefined` errors only in the bundle.
**Phase:** P2 (bootstrap), P5.

### 15. NestJS on Lambda: cold starts and the handler pattern

**What goes wrong:** First request takes 3-6 s (a visible spinner and perhaps a timeout in the SPA). The Nest app is recreated on every invocation.
**Why it happens:** Heavy bootstrap (Swagger generation at startup, many modules), `NestFactory.create` inside the handler, large bundle.
**How to avoid:**
- Cache the server in a module-level promise (`let cached; cached ??= bootstrap()`).
- Use the Express adapter plus `@codegenie/serverless-express` (or `@vendia/serverless-express`).
- Minify and tree-shake. Use `NestFactory.create(AppModule, {logger: [...]})`.
- Set memory to 512-1024 MB (CPU scales with memory).
- Create AWS SDK clients at module scope. Use `DynamoDBDocumentClient` v3 only, not the whole SDK.
- Generate the OpenAPI JSON at build time and serve it as a static file or an object, instead of building the document on every cold start.
- Do not pay for provisioned concurrency (not free tier).

**Warning signs:** CloudWatch `Init Duration` above ~1.5 s. A bundle over ~5 MB.
**Phase:** P2, P5.

### 16. Swagger UI in Lambda

**What goes wrong:** `/docs` loads blank or with 404/403 for JS and CSS. UI assets resolve to the wrong path under the stage prefix.
**Why it happens:** `swagger-ui-dist` assets are read from the filesystem (not bundled by esbuild), and the API Gateway stage (`/prod/`) changes the base path. Binary handling of `.png/.css/.js` is also a factor.
**How to avoid:**
- Use `SwaggerModule.setup('docs', app, doc, { customCssUrl, customJs, customfavIcon })` pointing to a CDN-hosted `swagger-ui-dist` build, or copy `swagger-ui-dist` into the bundle with `commandHooks`/`nodeModules`.
- Or serve the spec JSON from the API and a single static HTML page that loads Swagger UI from the CDN.
- Set the `servers` entry from an env var so "Try it out" uses the right base URL including the stage.
- Use the `$default`/single stage with a clean base path, or set `app.setGlobalPrefix` consistently.
- Test `/docs` from the deployed URL, not only locally. The README link must open without a login.
- Ensure the CSP on the API (Helmet) allows the Swagger UI assets or relax it only on `/docs`.

**Warning signs:** Blank page with a console error about a MIME type or a blocked script.
**Phase:** P5 (verify deployed), P6 (Helmet interaction).

### 17. API Gateway REST: 29 s, base path, CORS preflight

**What goes wrong:**
- The request times out at 29 s (Lambda timeout longer than the gateway limit gives a 504).
- Preflight `OPTIONS` returns 403/404 because the gateway has no OPTIONS route or Nest never sees it.
- CORS headers are missing on gateway-generated errors (4xx from throttling, 502).
- Duplicate or conflicting headers when both the gateway and Nest set CORS.

**Why it happens:** Two layers can answer CORS. Gateway-generated errors never pass through Nest.
**How to avoid:**
- Set the Lambda timeout to about 10-15 s (below 29 s) and keep the provider HTTP client timeout lower (for example 8 s) with a single retry on idempotent GETs only. Never retry the POST create without the same reference.
- Choose one owner for CORS. Recommended: `defaultCorsPreflightOptions` in CDK with the exact CloudFront origin, plus `app.enableCors({origin: <same>})` in Nest for actual responses. Add `GatewayResponse` entries (DEFAULT_4XX/5XX) with CORS headers so throttling 429s are readable by the browser.
- The CloudFront origin is only known after deploy. Wire it with a CDK token (a circular dependency risk between the web stack and the API stack). Solve it by putting both in one stack, or by passing the CloudFront domain via SSM/parameter, or by making the API allowlist read from env set after the distribution is created (order the constructs so the distribution does not depend on the API URL at synth time).
- Allow the `Idempotency-Key` header explicitly in `allowedHeaders`.
- The API stage prefix changes base paths. Use a proxy resource (`{proxy+}`) with `ANY` and test `/products` through the deployed URL.

**Warning signs:** CORS error in the browser on a 429/502 but not on 200s. Works from curl but not from the SPA.
**Phase:** P5, P6.

### 18. Throttling and rate limiting that breaks your own polling

**What goes wrong:** The SPA's polling and the evaluator's refreshes trigger 429s from a too-tight usage plan.
**How to avoid:**
- Set the stage-level throttle with headroom (for example 20 rps / 40 burst) and a stricter per-route limit only on `POST /transactions`.
- Handle 429 on the client with backoff (do not stop polling on a 429).
- Add an in-app limiter (`@nestjs/throttler`) only if you accept its in-memory state being per-container, and say so.

**Phase:** P6.

### 19. DynamoDB modeling

**What goes wrong:**
- Scans for list endpoints.
- Hot partition keys (irrelevant at this scale, so do not over-engineer).
- A GSI that is needed after the fact (transactions by customer, delivery by transaction).
- Numbers returned as strings or `Set` types leaking into JSON.
- Float values for money.
- No `ConsistentRead` on the read right after a write, so polling reads stale data.

**How to avoid:** Design the access patterns first and put them in the README data model: product by id, products list (a small scan of a 3-5 item table is acceptable and should be justified), transaction by id, transactions by customer (GSI), delivery by id and by transaction id, customer by email (the key itself, which makes the upsert idempotent). Use `ConsistentRead: true` for `GET /transactions/:id`. Marshall with `removeUndefinedValues: true`.
**Phase:** P2.

### 20. Hexagonal/ROP done as ceremony

**What goes wrong:** Controllers contain logic. Use cases throw exceptions anyway (so the ROP bonus is not earned). The domain imports `@nestjs/*` or the AWS SDK. A `Result` type with no tests.
**How to avoid:**
- Domain and application folders import nothing from Nest, AWS or Zod-at-the-edge. Enforce with an ESLint `no-restricted-imports` or `eslint-plugin-boundaries` rule so the architecture is checked in CI.
- Use cases return `Result<T, DomainError>`. Adapters convert thrown infra errors to `Err` at the boundary. A single exception filter or mapper maps error kinds to HTTP codes (409 stock, 422 validation, 502 provider, 404).
- Do not use try/catch for control flow inside use cases.

**Phase:** P2 (set the rules before writing use cases; retrofitting is expensive).

### 21. Jest: ESM, Vite, and `import.meta.env`

**What goes wrong:** `SyntaxError: Cannot use 'import.meta' outside a module` in front tests. Jest cannot parse ESM-only packages. CSS/image imports fail.
**Why it happens:** Jest is mandatory (no Vitest) but the app is built with Vite, which exposes env via `import.meta.env`.
**How to avoid:**
- Isolate env access in a single `src/config/env.ts` and mock that module in tests (`jest.mock('../config/env')`), or transform with `babel-plugin-transform-vite-meta-env` or `ts-jest` with a custom transformer. The wrapper approach is the simplest and most transparent.
- Use `jest-environment-jsdom`, `@testing-library/react` and `@testing-library/jest-dom`.
- `moduleNameMapper` for `\.css$` (identity-obj-proxy or a stub) and for images and SVGs.
- Use `ts-jest` or `@swc/jest` and set `isolatedModules` consistently with the `tsconfig` (TS 6 and ESLint 10 are new; verify that `ts-jest`/`jest` versions support TS 6, and pin if there are warnings).
- Add `transformIgnorePatterns` exceptions only when an ESM dependency requires it.
- Avoid libraries that are ESM-only if a CJS-compatible alternative exists.

**Warning signs:** Tests pass in one package and fail in another. A first test run only after most of the UI exists.
**Phase:** P1 (get one real test passing in each app on day one).

### 22. Coverage: passes locally, fails in CI, or is gamed

**What goes wrong:**
- CI fails on coverage that was fine locally (different file sets, snapshots, `collectCoverageFrom` not matching, Node/OS differences, uncollected files that are not imported by any test and so count as zero or are invisible).
- Coverage looks high because files were excluded (`coveragePathIgnorePatterns` full of source files). Evaluators open `jest.config` and look.
- The threshold applies globally, so one big untested file hides behind others.
- Thresholds lowered to pass.

**How to avoid:**
- Set `collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/main.tsx', '!src/**/index.ts' (barrels only), '!src/**/*.stories.*']` and keep the exclusion list short and justifiable (entrypoints, bootstrap, type declarations, generated code). Comment each exclusion.
- Always run `jest --coverage` with `coverageThreshold` for all four metrics at 80+ (aim for 85+ so there is a margin) in both apps, enforced in the CI job from the first PR.
- Do not exclude `infrastructure` adapters. Test them with mocked AWS clients (`aws-sdk-client-mock`) and a fake `fetch`.
- Run the tests in CI exactly as locally (`pnpm turbo test -- --ci --coverage`). Use a lockfile and a pinned Node.
- Publish the coverage table in the README from the real run (lcov-summary), and keep it updated.
- Do not count `infra/` CDK in the threshold unless you test it (use snapshot or fine-grained assertions if you include it).

**Warning signs:** Coverage at 100% with fewer than ~15 test files. A long ignore list. Branch coverage far lower than statements (error paths untested, which is where the ROP `Err` branches live).
**Phase:** P1 (gate), then every phase (never let it drift).

### 23. Monorepo Jest wiring and testing Redux persist

**What goes wrong:** `packages/contracts` is imported as TS source and Jest cannot resolve it. Root-level Jest config picks up the wrong `tsconfig`. Persist tests hit a real `localStorage` and leak state between tests. The rehydration flow is untested.
**How to avoid:**
- Map workspace packages with `moduleNameMapper` or build `contracts` to CJS+ESM and consume the built output. Pick one approach and use it in both Jest and Vite (`resolve.alias`).
- Per-app `jest.config.ts` and a Turborepo `test` task with the correct `dependsOn: ['^build']` and cache outputs (`coverage/**`).
- In persist tests, use a mock storage (`createWebStorage` stub or `redux-persist` `storage` swapped), call `persistor.flush()`, and then re-create the store to assert rehydration, including the resume-polling-on-PENDING behavior and absence of card data.
- Reset the store and timers per test (`jest.useFakeTimers()` for polling).

**Phase:** P1, P4.

### 24. Frontend CSS and viewport pitfalls

**What goes wrong:** The backdrop or modal overflows on 375x667. The Pay button is hidden behind the iOS Safari toolbar. Inputs zoom the page on focus.
**Why it happens:**
- `100vh` includes the area under the browser UI on iOS Safari.
- Input font-size below 16px triggers auto-zoom on iOS.
- A modal with a fixed height and no internal scroll.
- A body behind the modal still scrolls.

**How to avoid:**
- Use `min-height: 100dvh` (with a `100vh` fallback declared first) and `max-height: 100dvh` on modals. Make the modal body `overflow-y: auto; overscroll-behavior: contain` with a sticky footer for actions. Respect `env(safe-area-inset-bottom)`.
- Set `font-size: 16px` (1rem) minimum on inputs, selects and textareas. Do not disable zoom with `maximum-scale=1` (an accessibility failure).
- Lock body scroll while the modal or backdrop is open.
- Inline form validation messages must not push the layout out of the viewport on a small screen.
- Test at 375x667 and 320 wide, in Chromium, Firefox and WebKit (Playwright can run the three engines for a manual or small smoke check even though E2E is not required). Test with long Spanish text and long names or emails (use `overflow-wrap:anywhere`, `min-width:0` on flex children).
- A Material-style backdrop is two layers (back layer with the product context, front layer with the summary). Its height must be computed with `dvh`, not fixed pixels.

**Warning signs:** The primary button is below the fold with no scroll. A horizontal scrollbar at 375 px.
**Phase:** P4.

### 25. Card field input pitfalls

**What goes wrong:** `type="number"` strips leading zeros, shows spinners, changes values on wheel scroll, allows `e`, and breaks the cursor position and formatting. The expiry field accepts `13/99`. Luhn passes for obviously wrong lengths. Brand detection fails for 2-series MasterCard.
**How to avoid:**
- Use `type="text" inputMode="numeric" autoComplete="cc-number" pattern="[0-9 ]*"`. Format with spaces (for example 4-4-4-4) while keeping the caret stable. Cap the length by brand (VISA 13/16/19, MasterCard 16).
- MasterCard BINs: 51-55 and 2221-2720. VISA: starts with 4.
- Expiry as `MM/YY` with month 01-12 and "not in the past" (the current month is valid). Compute with an injectable clock for tests.
- CVC 3 digits (4 only for brands that need it, which is not VISA/MasterCard, so be explicit about the choice).
- Unit-test the Luhn function with known valid/invalid numbers and edge lengths. Do not log the values.
- Colombian phone/address validation should accept `+57` and 10-digit mobile numbers (starting with 3). Do not over-restrict names (accents, `ñ`, apostrophes).

**Phase:** P4.

### 26. Images and CLS (rubric: fast images, no overflow)

**What goes wrong:** Layout shifts when images load. Huge JPEGs from an unsplash-like source. Lazy-loading the hero image hurts LCP.
**How to avoid:**
- Self-host a few optimized images in `public/` (webp or avif, with a jpeg/webp fallback via `<picture>`), with `width`/`height` attributes (or `aspect-ratio`) set on every `<img>`, `srcset` and `sizes`, `loading="lazy"` for list items below the fold, and `fetchpriority="high"` with eager loading for the first/hero image.
- Hash the filenames and cache them as immutable (CloudFront cache policy).
- `max-width:100%; height:auto` with the intrinsic ratio kept.
- Check Lighthouse CLS and a total image weight per page.
- Brand logos for VISA/MasterCard as inline SVG (no extra request, no CLS).

**Phase:** P4, P5 (cache headers).

### 27. CSP vs the SPA and the tokenization calls

**What goes wrong:** The strict CSP blocks the card-tokenization `fetch` to the provider, blocks Vite's inline scripts or module preloads, or blocks the API calls. The app is blank in production only.
**Why it happens:** `connect-src` must list both the API origin and the provider origin (the sandbox host, which you must not write in files that are versioned... put it in the CDK context or an env var injected at synth time). Vite dev injects inline scripts (the React refresh preamble), but a production build is mostly external, so a CSP that works in prod can break `vite dev` and vice versa. Inline `style` attributes (React `style={}`) need `style-src 'unsafe-inline'` or must be avoided.
**How to avoid:**
- `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' <API origin> <provider origin>; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests`.
- Build the policy string in CDK from tokens and config (the API URL is a token), not by hand. The provider origin comes from a CDK context value or env var that is not committed.
- Avoid inline styles in React for static things (use CSS classes), so `style-src 'self'` can stay strict, which is what scores an A on Observatory.
- Do not add third-party fonts or analytics. Self-host fonts.
- Test the CSP on the deployed distribution with the browser console open, doing a full tokenization. Use `Content-Security-Policy-Report-Only` first if unsure.

**Warning signs:** "Refused to connect" in the console. It passes on localhost.
**Phase:** P6 (but deploy the first CloudFront version in P5 without a CSP so the app is verified first, then add headers and re-test the full flow).

### 28. CloudFront SPA routing, OAC and cache invalidation

**What goes wrong:**
- A refresh on `/checkout/status` returns an S3 `AccessDenied` XML (403) because the private bucket answers 403 for missing keys.
- Stale `index.html` after a deploy.
- OAC policy not applied, or the bucket is public by mistake.

**How to avoid:**
- Add `errorResponses` for both 403 and 404 returning `/index.html` with status 200 (short TTL, for example 0-10 s).
- Use `S3BucketOrigin.withOriginAccessControl` (L2, in recent aws-cdk-lib) with `blockPublicAccess: BLOCK_ALL`. Do not use website hosting.
- Deploy with `BucketDeployment` with `distribution` and `distributionPaths: ['/*']` (it triggers the invalidation). Hashed assets are cached long, `index.html` with `no-cache`.
- Caution: the 403/404 fallback also applies to the API paths if the API is behind the same distribution. Keep the API on its own API Gateway URL (as planned), so there is no conflict.
- Set `defaultRootObject: 'index.html'` and `redirectToHttps`.
- Beware that SPA fallback masks genuinely missing assets (a JS 404 returns HTML and leads to "Unexpected token <"). Hash filenames avoid it.

**Phase:** P5.

### 29. Secrets leaking into the Vite bundle

**What goes wrong:** Anything prefixed `VITE_` is inlined into the public JS. A private, integrity or events key under that prefix is exposed. Also `define` blocks or `process.env` shims.
**How to avoid:**
- Only the public provider key and the API base URL are `VITE_`.
- Add a CI step that builds the web app and greps `dist/` for secret-shaped patterns (the key prefixes for private keys, long hex strings) and fails.
- Never load `.env` of the API from the web package. Keep separate `.env` files per app.
- Review `vite.config` for `loadEnv(mode, cwd, '')` with an empty prefix, which exposes everything.

**Phase:** P1 (guard), P5 (verify the deployed bundle).

### 30. CDK: bootstrap, outputs, and wiring the API URL into the SPA

**What goes wrong:**
- `cdk deploy` fails with a missing bootstrap (`cdk bootstrap` must run once per account and region) or a region mismatch (the CloudFront ACM certificate region issue applies only with a custom domain, which is out of scope).
- The SPA is built before the API URL exists, so the URL cannot be baked in.

**How to avoid:**
- Document `cdk bootstrap aws://ACCOUNT/REGION` as a prerequisite. Pin the region.
- Two-step wiring: deploy the API stack, read the `CfnOutput` (`ApiUrl`), then build the web with `VITE_API_URL` and deploy the web stack. Script it (`pnpm deploy` runs `cdk deploy Api --outputs-file`, then builds the web with that value, then `cdk deploy Web`).
- Alternative that avoids the build-time dependency: write a `config.json` into the bucket with `BucketDeployment` using `Source.jsonData('config.json', { apiUrl: api.url })` (resolved at deploy time), and let the SPA fetch `/config.json` at startup. This keeps one build for any environment. Remember to allow it in `connect-src 'self'` and to not cache it.
- Keep the stack outputs free of secrets. The generated outputs file (`cdk-outputs.json`) must be gitignored.
- `cdk diff` before deploy. Add `removalPolicy: DESTROY` and `autoDeleteObjects` for the bucket (with a note), and `RETAIN` or point-in-time recovery for the table, as a deliberate documented choice.

**Phase:** P5.

### 31. CDK cost and secrets storage

**What goes wrong:** An unexpected AWS bill. Secrets Manager costs about 0.40 USD per secret per month after the trial. Provisioned throughput, NAT gateways, WAF, X-Ray and API Gateway caching are not free. CloudWatch logs without retention accumulate.
**How to avoid:**
- Prefer SSM Parameter Store with `SecureString` (standard tier is free). Caveat: CDK cannot create `SecureString` parameters via CloudFormation. Create them out-of-band (`aws ssm put-parameter --type SecureString`) and reference by name, then read at cold start (cache in module scope) with IAM `ssm:GetParameter` + KMS decrypt on the default `aws/ssm` key. Do not put the secret in the Lambda env var as plaintext via CDK (it shows in the CloudFormation template and the console).
- If using Secrets Manager, limit it to one JSON secret with all provider keys (one secret, about 0.40 USD/month). Pick one and document the choice in the README.
- DynamoDB `PAY_PER_REQUEST`. Lambda memory modest. `logRetention` of 1-2 weeks. No VPC, no NAT, no WAF, no provisioned concurrency.
- Set an AWS Budget alarm and tear down (`cdk destroy`) after evaluation if wanted. State that in the README.

**Phase:** P5.

### 32. Security headers and Observatory grading gotchas

**What goes wrong:** The Observatory grade is stuck at B or C. Causes: CSP with `unsafe-inline`/`unsafe-eval`, no SRI where external scripts exist, missing `X-Content-Type-Options`, HSTS `max-age` too low, missing redirect from HTTP to HTTPS, cookies without flags (none exist here), a missing `Referrer-Policy`.
**How to avoid:**
- `ResponseHeadersPolicy` with `strictTransportSecurity` (at least 1 year, `includeSubdomains`; do not add `preload` unless you own the domain, and it does not apply to the default `cloudfront.net` domain anyway), `contentTypeOptions: {override:true}`, `frameOptions: DENY`, `referrerPolicy: STRICT_ORIGIN_WHEN_CROSS_ORIGIN` (or `no-referrer`), `contentSecurityPolicy` with `override: true`, plus a custom `Permissions-Policy` header via `customHeadersBehavior`.
- Caveat to know up front: Observatory scores the host it is given. For the SPA that is the CloudFront domain, which you control. The API Gateway domain cannot get the CloudFront policy, so Helmet in Nest is what covers the API (and it does not cover gateway-generated responses).
- Scan the real deployed URL and put the grade and date in the README. A shared default domain such as `cloudfront.net` may have scanning quirks (check that the scan reaches your distribution and not a generic page).
- CORS: never `*` and never reflect the request origin blindly. The allowlist is the exact CloudFront URL (plus `http://localhost:5173` only in dev, read from env, absent in prod).
- Re-run the whole checkout flow after enabling the headers (see Pitfall 27).

**Phase:** P6.

### 33. Process: history, giant commits, README gaps

**What goes wrong:** One commit with the whole app, or a repo whose history starts with the finished work (the brief treats a repo without progressive history as fraud). PRs that are merged with no review trail. A README missing required items. Bot-like or vague commit messages.
**How to avoid:**
- One branch and PR per phase or feature (GitHub Flow), conventional commits (`feat(api): ...`), commits small enough to describe in one line, squash only if each PR is itself small. Prefer merge commits or rebase-merge to preserve the progression.
- Commit tests with the code they cover (also protects coverage from the first PR).
- Never rewrite published history except the brand-leak emergency (Pitfall 13).
- Keep a README checklist mapped to the rubric: architecture diagram, DynamoDB data model (keys, GSIs, access patterns), public Swagger link, coverage tables (front and back, from the real run), deploy links (web and API), local setup (env vars by name with a `.env.example`, how to seed, how to run tests), test card numbers (public sandbox numbers only), design decisions (polling-first, webhook caveat, reservation expiry), Observatory result.
- Verify the links in a private/incognito window after the last deploy. Verify that the README does not name the provider or company.

**Warning signs:** `git log --oneline | wc -l` under about 30 at the end. A README written in the last hour.
**Phase:** P1 (set up the PR template and branch convention), P7 (README audit).

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Trusting the client total | Less code | Fraudulent amounts, fails the "API correcta" review | Never |
| Read-then-write on stock | Simple | Oversell | Never |
| Excluding hard-to-test files from coverage | Quick pass | Evaluators see it; loses points | Only entrypoints/bootstrap/generated, with comments |
| Plaintext secrets in Lambda env via CDK | Fast wiring | Visible in template and console | Never (use SSM/Secrets) |
| `Scan` for the product list | No GSI | Cost and latency as the table grows | Acceptable for the 3-5 item seed, documented |
| In-memory throttler | No infra | Per-container only | Acceptable as defense in depth next to gateway throttling |
| Single stack for web and API | Avoids the CORS/URL cycle | Larger blast radius | Acceptable here |
| Lowering a coverage threshold | Green CI | Violates a hard rule | Never |
| Skipping reservation expiry | Less code | Stock stuck by abandoned PENDINGs | Only if lazy release on read is implemented |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Provider: tokenization | Sending the PAN through your API | Browser calls the provider with the public key, API receives the token only |
| Provider: create transaction | Signing different values than sent | One object feeds both the body and the signature |
| Provider: acceptance | One token cached forever, or only one of the two | Fetch fresh, honor expiry, send both if required |
| Provider: status | Treating any non-PENDING string as final without mapping | Zod enum of known statuses, unknown = visible error |
| Provider: events | Setting the URL in the shared dashboard | Polling is primary, the webhook is tested with synthetic payloads |
| Provider: errors | Mapping every provider failure to 500 | 502 for provider failure, 422 for rejected data, compensate the reservation |
| DynamoDB | Catching `TransactionCanceledException` generically | Inspect `CancellationReasons` to distinguish stock vs duplicate |
| API Gateway | Lambda timeout above 29 s | Lambda about 10-15 s, provider client timeout about 8 s |
| CloudFront + S3 | Public bucket or website endpoint | Private bucket + OAC + 403/404 fallback |
| SSM/Secrets | Reading on every invocation | Read once per container, cache in module scope |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Cold start with Nest + Swagger build | First request over 3 s | Cached app, static OpenAPI, 512+ MB | Every idle period |
| Aggressive polling | 429 from gateway, many Lambda invocations | Backoff, cap, no overlapping requests | A few concurrent users with a tight loop |
| Provider call on every poll | Slow polls | Skip if recently refreshed | Under repeated refreshes |
| Unoptimized images | Slow LCP, CLS | webp/avif, dimensions, `srcset` | Mobile on 3G |
| Eventual-consistency reads | Poll shows stale PENDING | `ConsistentRead` on the transaction read | Right after writes |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Private key or integrity secret under `VITE_` | Full compromise of the sandbox keys | Prefix rule, dist grep in CI |
| Webhook without checksum or with `===` compare | Forged approvals | Recompute from the listed properties, `timingSafeEqual` |
| Accepting `amount` from the client | Price tampering | Server-side recompute |
| PAN/CVC in Redux persist, logs or DTOs | PCI scope, instant evaluator penalty | Local state only, whitelist persist, `forbidNonWhitelisted`, redaction test |
| CORS `*` or reflected origin | Cross-origin abuse | Exact allowlist from env |
| Provider origin or key hardcoded in CSP/config files | Hard-rule violation | CDK context or env, never committed |
| Verbose errors exposing stack or provider payloads | Information disclosure | Uniform error shape, log server-side only, redacted |
| IDOR on `GET /transactions/:id` | Reading others' data | Unguessable ids (ULID/UUID), return minimal fields; there is no auth, so document the limits |
| Provider key echoed in logs on 4xx | Leak | Redact the `Authorization` header in the client wrapper |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Spinner with no timeout | Stuck user | Cap, message, manual "check again" |
| Refresh mid-payment loses everything | Double charge risk | Persist `{transactionId}` and resume polling |
| Pay button remains active | Duplicate payments | Disable in flight, idempotency key |
| Generic "Error" on decline | No next step | Distinct DECLINED/ERROR/VOIDED copy with a retry path |
| Stock shown stale after purchase | Confusion | Refetch products on returning to screen 1 |
| Quantity above stock selectable | Server 409 surprise | Clamp the selector, still handle 409 |
| No visible acceptance links | Compliance and trust | Links and checkbox in the modal |
| Layout hidden under the iOS toolbar | Cannot press Pay | `dvh`, safe-area insets, sticky action bar |

## "Looks Done But Isn't" Checklist

- [ ] **Payment flow:** works with the approved card but the declined, error and expired-token paths are untested. Verify each status end to end.
- [ ] **Refresh recovery:** survives a refresh on the status screen. Verify with PENDING, plus after the app was closed and reopened.
- [ ] **Stock:** two parallel purchases of the last unit. Verify exactly one succeeds and the other gets 409, and a decline restores stock exactly once.
- [ ] **Webhook:** accepted with a valid checksum, rejected with a tampered one, duplicate delivery is a no-op.
- [ ] **Coverage:** thresholds are enforced in CI, `jest.config` has a short, justified exclusion list, README tables match the CI run.
- [ ] **Deployed app:** works from an incognito window on a phone, not only on the dev machine. Verify CORS, CSP and a deep-link refresh.
- [ ] **Swagger:** public URL loads its assets and "Try it out" hits the deployed API.
- [ ] **Headers:** Observatory scan of the deployed CloudFront URL, result in the README.
- [ ] **Bundle:** `dist/` contains no private key patterns and no provider sandbox host outside the config source (and no brand strings).
- [ ] **Git:** `git log --all` and the tree contain no provider/company name, no keys. History shows branches and PRs per phase.
- [ ] **README:** every rubric item has a corresponding section and a working link.
- [ ] **Responsive:** 375x667 and 320 wide in Chromium, Firefox and WebKit: no horizontal scroll, primary button reachable, inputs do not zoom.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Brand/secret in unpushed commits | LOW | Amend/rebase, rerun the guard on the full log |
| Brand/secret pushed | HIGH | Stop, `git filter-repo` replace, force-push, recreate the remote if PR refs retain it, rotate keys, add the guard to commit-msg and CI |
| Oversell found in tests | MEDIUM | Move to a single conditional `TransactWrite`, add a concurrency test |
| Orphaned reservations in the table | LOW | One-off script to release PENDING older than N min, then add expiry logic |
| Lambda bundle missing modules | LOW | Add `externalModules`/bundle includes, add a bundle smoke test |
| CSP breaks the app | LOW | Switch to Report-Only, read violations, add the missing origin from config |
| Coverage under threshold near the end | MEDIUM | Add tests for real logic (error branches first). Never lower the threshold or hide files |
| No progressive history | HIGH | Cannot be repaired honestly. Prevention is the only option |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 13 Brand/secret leakage | P1, continuous | Guard in pre-commit, commit-msg and CI over the tree and `git log` |
| 29 Secrets in the Vite bundle | P1 guard, P5 verify | CI grep over `dist/`, review of the deployed bundle |
| 21 Jest ESM/Vite | P1 | A real test passes in both apps in the first PR |
| 22 Coverage gaming/CI drift | P1 | Threshold fails CI when lowered coverage is simulated, short ignore list |
| 23 Monorepo Jest/persist | P1, P4 | Rehydration test with mock storage |
| 20 Hexagonal/ROP ceremony | P2 | ESLint boundaries rule, use cases return `Result` |
| 19 DynamoDB modeling | P2 | Access patterns in the README, `ConsistentRead` on transaction reads |
| 7 Oversell/orphaned reservations | P2, P3 | Concurrency test, compensation test, expiry test |
| 8 Non-idempotent outcome | P2, P3 | Matrix test of poll x webhook x repeats |
| 9 Reference/idempotency | P2, P3, P4 | Replay test with the same key returns the same transaction |
| 2 Amounts/cents/COP | P2, P3 | Money type tests, server recompute test |
| 1 Integrity signature | P3 | Test vs docs example, one sandbox smoke call |
| 3 Acceptance tokens | P3, P4 | Expired-token retry test, consent UI visible |
| 4 URL/key mix-ups | P1, P3 | Boot-time config validation, key-prefix assertion |
| 5 Shared account/dashboard | P3, P7 | Polling-only flow works, README caveat |
| 6 Webhook checksum | P3 | Valid, tampered and duplicate payload tests |
| 10 Polling | P3, P4 | Fake-timer tests, cap and resume on refresh |
| 11 Test card behavior | P3, P7 | Per-status mocked tests, README with public numbers |
| 12 PAN/CVC leakage | P4 (+P1 helper) | Persisted-state assertion, DTO rejects extra fields, log redaction |
| 24 Viewport/CSS | P4 | 375x667 and 320 check in three engines |
| 25 Card inputs | P4 | Unit tests for Luhn, brand, expiry, formatting |
| 26 Images/CLS | P4, P5 | Lighthouse CLS near 0, dimensions on every `<img>` |
| 14 esbuild bundling | P2 bootstrap, P5 | Bundle smoke test, deployed `GET /products` |
| 15 Cold starts | P2, P5 | `Init Duration` check in logs |
| 16 Swagger in Lambda | P5 | Deployed `/docs` opens, assets load |
| 17 API Gateway/CORS/29 s | P5, P6 | Browser preflight from the CloudFront origin, CORS on 429 |
| 18 Throttling | P6 | Polling does not hit 429 under normal use |
| 27 CSP vs tokenization | P6 | Full checkout on the deployed site after headers |
| 28 CloudFront SPA/OAC | P5 | Deep-link refresh returns the app |
| 30 CDK bootstrap/wiring | P5 | One-command deploy script from a clean checkout |
| 31 Cost/secrets storage | P5 | Budget alarm, no plaintext secrets in the synthesized template |
| 32 Headers/Observatory | P6 | Scan result A or better, recorded in the README |
| 33 History/README | P1, P7 | Commit count and PR trail, README checklist against the rubric |

## Sources

- Provider public docs on webhooks (event checksum from `signature.properties` values + timestamp + events secret, `X-Event-Checksum` header, 200-only acknowledgement, 3 retries within 24 h at 30 min / 3 h / 24 h, event URL set per environment in the merchant dashboard). Fetched 2026-12-15. HIGH confidence for these points.
- Provider public docs on the integrity signature, acceptance tokens, statuses, minimum amounts and sandbox test cards: the docs page for the widget returned 403 to the fetcher, so these items rely on prior knowledge. MEDIUM/LOW, marked "(verify)". Re-read the docs in P3 before coding.
- AWS CDK, API Gateway, CloudFront, SSM and DynamoDB behaviors (TransactWriteItems conditions and cancellation reasons, 29 s integration limit, OAC, SecureString not creatable in CloudFormation, Secrets Manager per-secret pricing): general AWS documentation knowledge, MEDIUM. Re-check CDK L2 names against the installed `aws-cdk-lib` version.
- NestJS on Lambda with esbuild (decorator metadata, optional `@nestjs/*` modules) and Jest with Vite `import.meta.env`: community-known issues, MEDIUM.
- Project constraints: `.planning/PROJECT.md`.

---
*Pitfalls research for: card-payment checkout challenge (React + NestJS/Lambda + DynamoDB + CDK)*
*Researched: 2026-12-15*
