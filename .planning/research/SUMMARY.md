# Project Research Summary

**Project:** Checkout Challenge
**Domain:** Mobile-first card-payment checkout SPA (React + Redux Toolkit) with a hexagonal NestJS API on Lambda, DynamoDB and AWS CDK, integrated with an external payment provider sandbox. Built as a scored hiring challenge.
**Researched:** 2026-12-15
**Confidence:** MEDIUM-HIGH (stack and internal architecture HIGH; provider wire details MEDIUM until probed)

## Executive Summary

This is a small, well-understood product shape: a 5-screen card checkout where the browser tokenizes the card straight against the provider with the public key, and a serverless API reserves stock atomically, creates the provider transaction with a server-computed amount and SHA256 integrity signature, and converges every outcome (poll, webhook, sweep) through a single idempotent use case. Experts build this with the PAN and CVC never leaving the browser, DynamoDB conditional and transactional writes as the only concurrency control, a polling front end (API Gateway cuts at 29 s, so no Lambda ever waits), and hexagonal layers with `Result` chaining so the domain stays free of Nest, AWS and Zod. The rubric rewards exactly this: 30 points for coverage, 20 each for flow, API and deploy, and 50 bonus points that are mostly architecture and CSS discipline.

The recommended approach is: build the API core first against in-memory fakes (this unlocks heavy, honest unit coverage early), deploy the API to AWS early to de-risk the 20-point deploy rubric and the Nest-on-Lambda bundling, probe the provider sandbox before writing the adapter, and build the web flow against fakes in parallel. Use the current stack verified on 2026-12-15: Node 24, NestJS 12 with native Zod (Standard Schema) validation and OpenAPI, Zod 4 in `packages/contracts`, Jest 30 with `@swc/jest` in both apps, Vite 8, RTK 2, esbuild ESM bundle through CDK `NodejsFunction`, and one CloudFront distribution fronting both the SPA and `/api/*`.

The main risks, in order: (1) provider wire details are only MEDIUM confidence (signature recipe, acceptance tokens, field names) and the shared sandbox account forbids dashboard access, so the webhook URL probably cannot be registered; polling must be the guaranteed path. (2) The hard rules (brand and secret leakage into a public repo's history, PAN/CVC leakage, coverage gaming) are disqualifying and must be guarded by CI from phase 1. (3) Stock integrity: oversell and orphaned reservations, solved by one conditional `TransactWrite` plus a single outcome use case guarded by `status = PENDING`. (4) Lambda bundling surprises (esbuild has no decorator metadata, Nest 12 is ESM-only), solved by explicit `@Inject`, an ESM bundle with a `createRequire` banner, and an early real deploy.

## Resolved Conflicts (single recommendation each)

| # | Conflict | Recommendation | Reasoning |
|---|----------|----------------|-----------|
| 1 | Routing: URL routes with guards (ARCHITECTURE) vs no router (STACK) | **No router. Persisted Redux `screen`/`step` plus `transactionId` drives the 5 screens.** | The flow is linear with 5 screens. Refresh resilience is already a hard requirement served by the persisted slice, and "back to product page" is just a state reset plus refetch. `react-router@8` fails under Jest even with allowlists; `7.18.7` works only with a TextEncoder polyfill, i.e. extra config and coverage surface for no rubric points. Result-screen resilience does not need a URL: the persisted `transactionId` triggers `GET /transactions/:id` on boot. Optional cheap polish: keep `history.replaceState` in sync with the step so Back does not leave the app, tested with a small hook. Revisit only if Back-button behavior looks bad in the manual pass. |
| 2 | Webhook: events URL is configured only in the merchant dashboard and the shared account must not be touched; user chose "polling + webhook" | **Polling through `GET /transactions/:id` is the guaranteed path. Build the `POST /webhooks/payment-events` endpoint fully (checksum from `signature.properties` values + timestamp + events secret, `timingSafeEqual`, 200 on duplicates and unknown references, 401 on tamper) and test it with signed fixtures. Document it in the README as implemented and tested but not registered.** | The flow must never depend on the webhook arriving. **NEEDS USER CONFIRMATION**: confirm that dashboard access is truly off-limits and that "implemented and tested, not registered" satisfies the intent of the "polling + webhook" decision. If the user has a legitimate, permitted way to register the URL, it becomes a one-line enhancement later; nothing in the design changes. |
| 3 | Secrets: PROJECT.md says Secrets Manager or SSM | **SSM Parameter Store `SecureString` (standard tier, free), created out-of-band by a documented script; CDK only references the parameter names and grants read.** | Secrets Manager costs about 0.40 USD per secret per month, outside the free tier. CloudFormation cannot create SecureString parameters, so out-of-band creation is also what keeps values out of the repo and the synthesized template. Three parameters (private key, integrity secret, events secret), read once per cold start and cached at module scope. PROJECT.md wording should be updated at the next transition. |
| 4 | Node engine: STACK needs >=24, skeleton says >=22 | **Bump root `engines` to `>=24`, add `.nvmrc` = 24, CI on Node 24, Lambda `NODEJS_24_X`.** | `@codegenie/serverless-express@5` declares `node >=24`. All lab recipes ran on 24. Do this in phase 1 so nothing is built on 22. Use `@types/node@^24`. |
| 5 | API behind CloudFront `/api/*` (same origin) vs separate API Gateway origin with CORS | **Same-origin: CloudFront serves `/*` from S3 and `/api/*` from API Gateway (origin path = stage, caching disabled). Nest uses `setGlobalPrefix('api')`. The SPA reads `/config.json` (written at deploy by `Source.jsonData`, `no-cache`) instead of build-time env.** | Removes the CloudFront/API circular dependency, the `/prod` prefix in public URLs and CORS in production, and makes `connect-src 'self' + provider origin` possible. Rubric still wants CORS restricted and Swagger public, so: Nest CORS is default-deny with only `http://localhost:<port>` allowed through an env var in dev; the raw API Gateway URL stays reachable and serves `/api/docs`; Swagger also works through CloudFront under its own behavior with a relaxed headers policy. SPA fallback must be a viewer-request CloudFront Function scoped to non-`/api` paths, NOT distribution-wide 403/404 error responses (those would rewrite API 404s). Keep REST API (v1) as decided. |
| 6 | Reservation expiry: EventBridge sweep vs lazy release on read | **Both, in this order: lazy reconciliation inside `GET /transactions/:id` (phase 4, mandatory baseline) and an EventBridge `rate(5 minutes)` sweep Lambda (phase 7, same bundle, `createApplicationContext`).** | Lazy reconcile only helps when someone looks; the sweep covers closed tabs and the crash window between PENDING stored and the provider call. The sweep always asks the provider before releasing, so an actually-approved payment is never released. Cost is free-tier negligible. Both call `ApplyPaymentOutcome`. If time is short, the sweep is the one item that may slip to v1.x, provided lazy release ships. |

Additional small conflicts settled:
- **Validation status:** 400 for malformed shape (Standard Schema pipe with `exceptionFactory` building the uniform error body); 422 for business-rule violations (quantity out of range, unsupported brand, missing acceptance). Document in Swagger.
- **Lambda timeout:** 15 s (below the 29 s gateway cut), provider HTTP timeout about 8 s, no retry on the create call, one retry on idempotent GETs only. Memory 1024 MB.
- **Persistence:** custom listener-middleware allowlist to `sessionStorage` with a versioned, Zod-validated envelope. No `redux-persist` (stale stable, beta revival).
- **Thunks, not RTK Query**, with ports injected through `extraArgument`.
- **Config on the web:** runtime `/config.json`, not Vite build-time env, so one build serves every environment.

## Key Findings

### Recommended Stack

Everything was checked against the npm registry on 2026-12-15 and the Jest, Nest, esbuild and Swagger recipes were executed in a scratch lab. The big surprise is NestJS 12 (ESM-only packages, native Standard Schema validation and OpenAPI generation), which makes `nestjs-zod` and `@asteasolutions/zod-to-openapi` unnecessary. Full pinned versions and install commands are in STACK.md.

**Core technologies:**
- **Node 24 / pnpm 10 / TypeScript 6 / Turborepo 2**: baseline; Node 24 required by the Lambda adapter.
- **NestJS 12.7 + Express 5**: framework; native Zod validation and OpenAPI via `@Body({ schema })` and `standardSchema`; explicit `@Inject(TOKEN)` everywhere because esbuild does not emit decorator metadata.
- **Zod 4 in `packages/contracts`**: one schema source for web forms, API validation, Swagger and the error envelope.
- **`@codegenie/serverless-express` 5 + esbuild ESM bundle via CDK `NodejsFunction`**: Lambda hosting; CJS bundles crash at load, so ESM with a `createRequire` banner, `keepNames: true`, optional Nest packages externalized, `swagger-ui-dist` assets copied next to the handler with a portable Node script.
- **`@aws-sdk/lib-dynamodb` 3.x**: `TransactWriteCommand` and conditional `UpdateCommand`; module-level singleton client.
- **React 19 + Vite 8 + RTK 2 + react-redux 9**: web; `vite-imagetools` + `sharp` for AVIF/WebP/`srcset` (image rubric); `react-hook-form` optional for forms.
- **Jest 30 + `@swc/jest` (both apps)**: required runner; swc avoids the TS 6 and `ts-jest` mode conflicts; API config transforms ESM-only `@nestjs/*` through an allowlist, no experimental flags; web config isolates `import.meta.env` in one mocked module.
- **supertest, aws-sdk-client-mock, DynamoDB Local (CI service container)**: HTTP-level tests, adapter command-input tests, and at least one real concurrency test for the no-oversell claim (outside the coverage gate).
- **aws-cdk-lib 2.279 + esbuild local bundling**: three stacks (Data, Api, Web); no Docker needed.
- **Helmet 9 + API Gateway stage throttling + CloudFront response headers policy**: security bonus; no in-memory throttler (meaningless on Lambda).

### Expected Features

**Must have (table stakes, mapped to rubric points):**
- Product list (3-5 seeded) and detail with COP price (integer pesos, cents only at the provider boundary), stock, bounded quantity selector, out-of-stock and 409 handling, loading/empty/error states
- Fast images: AVIF/WebP, fixed `width`/`height`, `srcset`, lazy loading except the LCP hero, no overflow at 375x667 and 320
- Card form: Luhn, expiry, CVC, holder, VISA/MasterCard detection (51-55 and 2221-2720), caret-safe formatting, correct `autocomplete`/`inputmode`, a11y labels and live errors, native `<dialog>` modal that scrolls internally
- Delivery form for Colombia (name, email, `+57` 10-digit mobile, department/city, address with a digit, legal id), one shared Zod schema in contracts
- Browser tokenization with the public key, acceptance checkboxes with permalinks (terms and personal data), two-layer Material backdrop summary with server-authoritative totals
- `POST /transactions` (server total, conditional reservation, integrity signature, provider create), `GET /transactions/:id` with provider reconciliation, idempotent outcome (APPROVED creates delivery; others release stock), webhook, `GET /deliveries/:id`
- Final screen for APPROVED / DECLINED / ERROR / VOIDED plus PENDING processing view, polling with backoff, timeout state with "check again"
- Persist allowlist, resume PENDING on refresh, stock refetch on return
- Uniform error envelope, correct status codes (200/201/400/404/409/422/429/502), public Swagger, throttling, CORS, headers
- Jest above 80% enforced in CI from phase 1; README with sandbox test cards (public numbers only) and expected outcomes

**Should have (differentiators):**
- `Idempotency-Key` on `POST /transactions` (promote to v1; it is cheap and the architecture already uses it as the transaction id)
- Installments selector (default 1), legal id collection, trimmed department/city lists
- Stale-PENDING sweep, request-id correlation, skeleton loaders with zero CLS, Lighthouse numbers in the README
- Optional Playwright smoke across three engines (only if time remains)

**Defer (v2+ / anti-features):** accounts, multi-product cart, other payment methods, 3DS redirects, per-city shipping, pagination, product CRUD, i18n, dark mode. Never: PAN/CVC persistence, client-trusted amounts, CSS frameworks or card UI kits, coverage padding.

### Architecture Approach

Browser tokenizes against the provider (public key only) and sends only token, brand and last4 to the API. The API is hexagonal: per-module `domain` (pure, no Nest/AWS/Zod/contracts), `application` (use cases with `Result`/`AsyncResult`, ports), `infrastructure` (DynamoDB adapters, provider adapter, controllers, Nest modules wired with `useFactory`). Layer rules are enforced in CI with `eslint-plugin-boundaries` or `no-restricted-imports` because they are a rubric item. DynamoDB is a single on-demand table with two GSIs (customer history; sparse PENDING index for the sweep), products under a fixed `CATALOG` partition for consistent reads after payment, transaction id equal to the provider reference and the idempotency key, deterministic delivery id derived from the transaction id.

**Major components:**
1. **`packages/contracts`**: Zod schemas, status enum, error codes; imported by web and API controllers only.
2. **API domain/application**: `Money`, `Email`, `Quantity`, `PricingPolicy`, transaction state machine, `CreateTransaction`, `GetTransaction`, `ApplyPaymentOutcome` (the single convergence point), `HandlePaymentWebhook`, `ExpirePendingTransactions`.
3. **`TransactionLedger` port** (intent-revealing atomic writes: `createPendingReservingStock`, `settleApproved`, `settleFailed`) instead of a leaky generic unit of work; `CancellationReasons` inspected by index to map to typed errors.
4. **Provider adapter**: acceptance tokens, integrity signer, HTTP client with timeout and redaction, webhook verifier; the domain never sees these concepts.
5. **Error to HTTP in one place**: exhaustive `switch` on error kind plus one global filter; controllers only translate.
6. **Web**: feature folders (`catalog`, `checkout`, `transaction`), RTK slices, thunks with injected `ApiClient` and `CardTokenizer` ports, polling via listener middleware, persistence allowlist, card values only in component state.
7. **Infra**: DataStack, ApiStack (Lambda, REST API, throttling, sweep rule), WebStack (S3 + OAC, CloudFront with `/api/*` behavior, headers policy, `config.json`).

### Critical Pitfalls

1. **Hard-rule leakage (brand, keys, sandbox URLs, PAN/CVC)** — extend the guard to commit-msg, branch names and CI over the tree and `git log`; CI greps `dist/` for secret shapes; only `VITE_`-free runtime `/config.json` carries the public key; persisted-state test asserts no card fields; DTOs reject unknown fields. Disqualifying and unrepairable once pushed.
2. **Oversell and orphaned reservations** — one `TransactWrite` (conditional `stock >= :q` update plus `attribute_not_exists` put); compensate on provider failure; lazy reconcile plus sweep; a `Promise.all` concurrency test on DynamoDB Local.
3. **Non-idempotent outcome (poll x webhook x sweep race)** — all paths call `ApplyPaymentOutcome`; the guard is `status = PENDING` inside the same transaction as the stock release or delivery put; loser reloads with a consistent read and returns the winner's result; test the full matrix.
4. **Provider contract errors** — signature order/cents/currency, two short-lived acceptance tokens, status mapping through a Zod enum with unknown values visible; one pure signer unit-tested against the docs vector; probe first.
5. **Lambda/Nest bundling and Swagger** — explicit `@Inject`, ESM bundle, externals list, `keepNames`, swagger assets copied; verify `/docs` and a real request through the deployed URL in the first deploy phase, not at the end.
6. **Coverage gaming or CI drift** — thresholds at 80 on all four metrics in both apps from the first PR, short commented exclusion list (entrypoints only), adapters tested with mocked clients, never lowered.

## Implications for Roadmap

Suggested structure: 8 phases at standard granularity, each one branch and one PR, conventional commits, tests committed with the code they cover. CI with coverage gates exists from phase 1 and is never relaxed. The API is deployed in phase 3.

### Phase 1: Foundations, CI Gates and Contracts
**Rationale:** Everything depends on contracts and a green, strict CI; hard-rule guards and the Jest recipes are cheapest to set up before code exists, and the Node bump must land before anything is built.
**Delivers:** Node 24 bump and `.nvmrc`; GitHub Actions (lint, typecheck, test with coverage thresholds at 80 for all four metrics in `apps/web` and `apps/api`, build) failing on any drop; one real passing test in each app on day one; Jest configs from STACK.md (swc, jsdom, Nest ESM allowlist, `import.meta.env` stub, asset mocks); `packages/contracts` (status enum, error envelope, entity and request schemas, shared delivery schema); `Result`/`AsyncResult`, `Money`, `Email` with type-inference tests; ESLint boundary rules; brand/secret guard extended to commit-msg and CI (tree and `git log`); `dist/` secret grep step; `.env.example` with names only; PR template and branch convention.
**Addresses:** coverage rubric (30 pts) foundation, clean code.
**Avoids:** pitfalls 13, 21, 22, 23, 29, 33.

### Phase 2: API Core Domain and DynamoDB Adapters
**Rationale:** Hexagonal domain and ROP use cases against in-memory fakes unlock heavy, honest coverage early and settle the concurrency design before HTTP exists; set architecture rules before writing use cases because retrofitting is expensive.
**Delivers:** products, customers, transactions, deliveries modules; `PricingPolicy` (server recompute), state machine, `CreateTransaction`, `ApplyPaymentOutcome`, `GetTransaction`, `ExpirePendingTransactions` use cases; key helpers and single-table layout; DynamoDB repositories and `TransactionLedger` with the three TransactWrites and cancellation-reason mapping; customer upsert with the email pointer item; idempotency via transaction id; reproducible seed script (3-5 products); adapter tests with `aws-sdk-client-mock`; one DynamoDB Local concurrency test (separate `test:int`, CI service container).
**Uses:** Zod-free domain, `@aws-sdk/lib-dynamodb`, fakes for ports.
**Avoids:** pitfalls 2, 7, 8, 9, 19, 20.

### Phase 3: HTTP Layer, Swagger and First AWS Deploy (API)
**Rationale:** Deploy early. The 20-point deploy rubric and the esbuild/Nest 12/Swagger-in-Lambda recipe are the highest infrastructure risk; finding bundling problems here costs hours, at the end it costs the project. A live API also lets the web phase use real products.
**Delivers:** Nest modules (factories, explicit `@Inject`), controllers for products/customers/deliveries/transactions (transactions return a stub until phase 4 or use a fake provider behind a flag), Standard Schema pipe, error filter and one-place HTTP mapping, Helmet, `setGlobalPrefix('api')`, Swagger with assets copied through the portable script, `lambda.ts` with cached app and `createApp(options)` testable core, supertest suites for status codes; CDK DataStack and ApiStack (REST API, throttling and 429 gateway response, 15 s timeout, 1024 MB, log retention); SSM SecureString creation script (names only) and IAM grants; deployed `GET /api/products` and `/api/docs` verified through the real execute-api URL; cold start measured.
**Addresses:** API rubric (20 pts), deploy partially, Swagger public.
**Avoids:** pitfalls 14, 15, 16, 17, 30, 31.

### Phase 4: Provider Probe, Adapter, Webhook and Server-Side Polling Path
**Rationale:** The provider adapter is the main external risk and everything about the real flow depends on it; the probe must come before the adapter is designed. Outcome idempotency is already built (phase 2), so this phase only wires triggers.
**Delivers:** throwaway probe script (env vars only, never committed with values) that confirms every item in the verification list below; `HttpPaymentProviderAdapter` (acceptance tokens fetched fresh per transaction with one retry on expiry, `IntegritySigner` unit-tested against the docs vector, timeouts, redaction, typed errors); full `POST /transactions` pipeline with compensation; `GET /transactions/:id` with lazy reconciliation and a short server-side guard on provider calls; `Idempotency-Key` replay (200 same payload, 409 different payload); webhook endpoint with verifier and signed-fixture tests (valid, tampered, duplicate, unknown reference); acceptance permalinks endpoint for the UI; per-status mocked tests (APPROVED, DECLINED, ERROR, VOIDED); one manual sandbox smoke checklist using the two public test cards; redeploy.
**Addresses:** transaction and delivery flow, webhook, idempotency.
**Avoids:** pitfalls 1, 3, 4, 5, 6, 9, 10 (server side), 11.

### Phase 5: Web Catalog and Checkout Entry
**Rationale:** Only needs contracts and the deployed (or faked) products API, so it can start in parallel with phase 4 via `ApiClient` fakes; the card form, tokenizer, delivery form and backdrop are the most UI-heavy and rubric-visible work.
**Delivers:** shell, `tokens.css` design tokens, flexbox/grid CSS without frameworks, runtime `/config.json` loader; ports and adapters (`HttpApiClient` parsing with contracts, `HttpCardTokenizer`); catalog slice and screens with `vite-imagetools` pictures, fixed dimensions, skeletons, out-of-stock and 409 handling; quantity picker; native `<dialog>` card and delivery modal with Luhn, expiry, brand logos, formatters, acceptance checkboxes, installments default 1; card values only in component state; tokenize, customer upsert, two-layer backdrop summary (`inert`, `aria-expanded`, `dvh`, safe-area, reduced-motion) with Pay and in-flight disabling; unit tests for every validator and formatter.
**Addresses:** image rubric (5 pts), CSS bonus (10), responsive bonus, flow rubric part.
**Avoids:** pitfalls 12, 24, 25, 26.

### Phase 6: Web Transaction Screen, Polling and Refresh Recovery
**Rationale:** Needs the real transaction endpoints from phase 4; this is where the 20-point flow rubric is actually earned end to end.
**Delivers:** transaction slice, listener-middleware polling (about 2 s backing off to about 5 s, cap about 2 min, abort on leave, tolerate 429/network errors, no overlapping requests), final screens for four statuses plus PENDING view and timeout "check again", "Try another card" re-entering the modal with delivery prefilled, "Back to products" resetting checkout and refetching stock; custom persistence allowlist with versioned Zod envelope, boot-time resume of PENDING polling, validation of stale persisted steps (expired or missing token sends the user back to the card form); persisted-payload test (no card fields, no 13-19 digit run); end-to-end manual run against the deployed API for all outcomes (approved, declined, any-other-card ERROR).
**Addresses:** refresh recovery, final status, stock update on return.
**Avoids:** pitfalls 10 (client), 12, 23.

### Phase 7: Web Deploy, Same-Origin Edge, Security Hardening and Sweep
**Rationale:** Headers are added after the first working CloudFront deploy (deploy without CSP first, verify the flow, then tighten and re-test the full tokenization). The sweep is small and uses the already-built use case.
**Delivers:** WebStack (private S3 + OAC, CloudFront with `/api/*` behavior, caching disabled, `AllViewerExceptHostHeader`, SPA fallback via viewer-request CloudFront Function scoped to non-`/api`), `BucketDeployment` with invalidation and `config.json`, response headers policy (CSP with `connect-src 'self'` plus provider origin from deploy-time config, HSTS, nosniff, frame-ancestors none, referrer policy, Permissions-Policy), separate relaxed policy for `/api/docs*`, Helmet verified on the API, CORS default-deny with env-driven dev origin, stage throttling tuned with polling headroom and a stricter limit on `POST /transactions`, EventBridge sweep Lambda with sparse GSI query, one-command deploy script from a clean checkout (bootstrap documented), Observatory scan of the CloudFront URL (target A or better, result recorded), `dist/` grep on the deployed bundle.
**Addresses:** deploy rubric (20 pts), security bonus (5).
**Avoids:** pitfalls 17, 18, 27, 28, 30, 31, 32, 6/7 (expiry).

### Phase 8: Polish, Cross-Browser and README
**Rationale:** Evaluators read the README and click through on a phone; this phase closes the rubric gaps with evidence.
**Delivers:** README mapped line by line to the rubric (architecture diagram, DynamoDB data model with keys, GSIs and access patterns, public Swagger link, front and back coverage tables from the real CI run, deploy links, local setup with env var names only, public sandbox test cards with expected outcomes, polling-first and webhook caveat, expiry design, Observatory result and date); responsive pass at 375x667 and 320 in Chromium, Firefox and WebKit (optional small Playwright smoke if time remains); Lighthouse numbers; console-clean and incognito checks; commit-count and PR-trail audit; final brand/secret scan over tree and full git log; budget alarm note and `cdk destroy` instructions.
**Addresses:** README (5), cross-browser bonus (5), clean-code evidence.
**Avoids:** pitfalls 11, 13, 33.

### Phase Ordering Rationale

- Contracts, kernel and CI gates come first because both sides consume them and thresholds must never be retrofitted.
- Domain and DynamoDB before HTTP and provider: outcome idempotency is the keystone, built and tested before any trigger is wired.
- The deploy happens in phase 3, before the provider and the web, because bundling, Swagger-in-Lambda and CDK wiring are the likeliest late surprises and the deploy rubric is worth 20 points.
- Phase 5 can overlap phase 4 (fake `ApiClient`), shortening the critical path; phase 6 needs phase 4 for real end-to-end behavior.
- Security headers come after a working CloudFront deploy so a strict CSP cannot mask functional bugs.

### Provider Wire Details to Verify With a Sandbox Probe (MEDIUM confidence; do this at the start of Phase 4, before writing the adapter)

Use a throwaway script reading env vars only. Confirm and record (in notes without keys or URLs):
- Merchant endpoint response: names of both acceptance tokens (terms and personal-data), permalinks, expiry; whether the personal-data token is mandatory.
- Tokenization response fields (`brand`, `last_four`) and request field formats (2-digit month and year, digits-only number).
- Integrity signature recipe and order: `reference + amount_in_cents + currency [+ expiration] + secret`, plain SHA256 hex (not HMAC); whether sandbox enforces it identically; the docs worked example as a unit-test vector.
- Create-transaction body: `payment_method` shape (`type`, `token`, `installments`), `customer_data` (`legal_id`, `legal_id_type` enum, phone and prefix handling), `shipping_address` field names, top-level `signature` field, minimum amount.
- Status values and mapping (PENDING, APPROVED, DECLINED, VOIDED, ERROR); whether sandbox returns PENDING first then flips, and typical latency.
- Duplicate `reference` error shape; whether the provider supports lookup by reference (needed by the sweep and by "reference already used" recovery).
- Webhook: header name (checksum header is documented as `X-Event-Checksum`), body signature block, retry policy (3 retries over 24 h, 200-only ack) are already HIGH; confirm the payload shape with a documented sample for the fixtures.
- Rate limits relevant to polling; behavior of the two public test cards and that other numbers end in ERROR.

### Research Flags

Phases likely needing deeper research during planning (`/gsd:plan-phase --research-phase <N>`):
- **Phase 4:** provider integration is MEDIUM confidence and the docs page was partly unreachable to the researchers; the probe is mandatory and some adapter design (acceptance token consent placement, lookup by reference) depends on it.
- **Phase 3:** Swagger-in-Lambda under API Gateway, CDK construct API names (from memory), and measured cold start; the pattern is lab-verified locally but never run on AWS.
- **Phase 7:** CloudFront `/api/*` origin wiring, viewer-request Function for SPA fallback, CSP built from deploy-time config, Observatory behavior on the default CloudFront domain.

Phases with standard patterns (skip research-phase):
- **Phase 1:** recipes already executed in the lab; just implement and verify contracts consumption by Jest and Vite (flagged MEDIUM, confirm in the first PR).
- **Phase 2:** hexagonal, ROP and DynamoDB conditional writes are well-established; the design is fully specified in ARCHITECTURE.md.
- **Phase 5:** standard React forms and CSS; the backdrop pattern and a11y notes are in FEATURES.md.
- **Phase 6:** RTK listener middleware and persistence are standard and the design is specified.
- **Phase 8:** documentation and verification.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions registry-verified 2026-12-15; Jest web and api, Nest 12 + Zod + Swagger, esbuild ESM bundle and Vite imagetools were executed in a lab. MEDIUM only for CDK construct names, DynamoDB test strategy and the real-Lambda run. LOW for `eslint-plugin-jsx-a11y` with ESLint 10. |
| Features | MEDIUM | Sandbox test cards and card-network ranges verified; provider flow fields come from prior knowledge and must be re-verified. UX, a11y and Colombian delivery conventions are well established. |
| Architecture | MEDIUM-HIGH | Internal design (hexagonal, ROP, single-table, TransactWrite semantics, convergence use case) is HIGH; provider wire details and CDK names MEDIUM. Researcher outputs disagreed on routing, Lambda runtime and timeout, which are resolved above. |
| Pitfalls | MEDIUM | Webhook checksum and retry policy verified against provider docs; signature, acceptance and status items flagged "(verify)". AWS and Nest-on-Lambda items are community-known. |

**Overall confidence:** MEDIUM-HIGH. The plan is sound and mostly verified; the single largest uncertainty is the provider contract, which a one-hour probe removes.

### Gaps to Address

- **Provider contract details**: resolved by the Phase 4 sandbox probe (list above); do not write the adapter before it.
- **Webhook registration**: needs user confirmation (see conflict 2); design is safe either way.
- **Contracts consumed as TS source by Jest (CJS) and Vite (ESM)**: verify in the Phase 1 PR; fall back to `moduleNameMapper` or a built output if `exports` pointing to `src/index.ts` fails.
- **Swagger UI and CSP**: strict SPA CSP breaks Swagger; confirm the separate `/api/docs*` behavior and relaxed policy in Phase 7, and that the raw execute-api `/docs` still works.
- **Real Lambda cold start and SSM read latency**: measure in Phase 3; mitigations are cached app promise, 1024 MB and no Swagger build on the hot path.
- **`import.meta.env` and runtime config**: single `config` module stubbed in Jest; confirm the public key and provider origin arrive only through `/config.json` and deploy-time context, never committed.
- **PROJECT.md wording**: update Secrets Manager to SSM SecureString, Node >=24, same-origin `/api`, and routing decision at the next phase transition.
- **MasterCard end to end**: sandbox documents only VISA-range test cards; MasterCard detection is unit-tested locally only. State this honestly in the README.
- **`GET /transactions/:id/delivery` vs `GET /deliveries/:id`** and extra HTTP verbs: do not invent endpoints to show verbs; use `GET`, `POST` and the real semantics, and note the choice in the README. Revisit only if the spec explicitly counts verbs.
- **`eslint-plugin-jsx-a11y` peer range**: allow via `peerDependencyRules` or rely on Testing Library role queries.

## Sources

### Primary (HIGH confidence)
- npm registry queried 2026-12-15 for every pinned version, peers and engines.
- NestJS v11 to v12 migration guide and Nest 12 and Swagger 12 package sources (Standard Schema pipe, `schema` option, `standardSchema` responses, `customSwaggerUiPath`).
- Jest ECMAScript modules documentation; scratch-lab runs on Node 24 (Nest 12 + Zod 4 + Swagger + Helmet bundled with esbuild ESM and served through the Lambda adapter; Jest 30 with swc for node and jsdom; Vite 8 + imagetools).
- Provider public webhook documentation: event checksum recipe, checksum header, retry policy, per-environment events URL set in the merchant dashboard.
- Provider sandbox test-data page: approved and declined public test cards; any other card ends in ERROR.
- Card network allocations (VISA prefix 4; MasterCard 51-55 and 2221-2720) and DynamoDB `TransactWriteItems` condition and cancellation semantics.

### Secondary (MEDIUM confidence)
- AWS CDK, API Gateway, CloudFront OAC, SSM and cost behavior from general AWS documentation knowledge; construct names to be re-checked against the installed `aws-cdk-lib`.
- Redux Toolkit listener middleware, Material Design Backdrop pattern, WAI-ARIA authoring practices, HTML autocomplete tokens.
- Community-known Nest-on-Lambda esbuild issues (decorator metadata, optional packages) and Jest with Vite `import.meta.env`.

### Tertiary (LOW confidence, needs validation)
- Provider integrity signature recipe, acceptance-token details, status set, minimum amount and `customer_data` fields: prior knowledge only; verify with the Phase 4 probe.
- InfoQ and community articles on Nest 12 (cross-check only).
- `.planning/PROJECT.md` for the locked decisions and rubric.

---
*Research completed: 2026-12-15*
*Ready for roadmap: yes*
