# Feature Research

**Domain:** Mobile-first single-product card checkout (5 screens) + serverless API (products/stock, transactions, customers, deliveries), built as a hiring challenge with a point rubric
**Researched:** 2026-12-15
**Confidence:** MEDIUM (sandbox test cards verified against the provider's official sandbox page; the rest of the provider flow is from prior knowledge of its public API plus the project brief, and must be re-verified against the provider docs when the integration phase starts. Card-network rules and a11y patterns are well-established.)

Scoring lens: the spec stresses "attention to detail". Evaluators will click through the deployed app on a small phone, try invalid cards, refresh mid-flow, then read code, git history and the README. Table stakes = anything that visibly breaks or is missing in that walkthrough.

## Feature Landscape

### Table Stakes (evaluators deduct if missing)

#### A. Product screen

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Product list (3-5 seeded) + detail with image, description, COP price, stock count | Spec screen 1 | LOW | Price formatted `Intl.NumberFormat('es-CO', {style:'currency', currency:'COP', maximumFractionDigits:0})`. Store money as integer COP; convert to cents (x100) only at the provider boundary. |
| Quantity selector bounded by min 1, stock and per-order max | Exercises atomic reservation | LOW | Disable +/- at bounds (do not silently clamp). Re-clamp if stock changes on refetch. |
| Out-of-stock state (button disabled, "Agotado" label, not hidden) | Realistic edge case | LOW | Also handle stock dropping to 0 between page load and pay (server returns 409, UI shows message and refetches). |
| Loading, empty and error states for product fetch | Detail evaluators check | LOW | Skeleton with fixed dimensions to avoid layout shift; retry button. |
| Images: webp/avif, explicit `width`/`height`, `srcset`+`sizes`, `loading="lazy"` for below-fold, eager + `fetchpriority="high"` for the LCP hero, `object-fit: contain`, `max-width:100%` | Rubric item (5 pts) | LOW-MED | Pre-generate 2-3 widths (e.g. 320/640/960) at seed/build time; `<picture>` with avif then webp. Reserve space with `aspect-ratio` so nothing jumps. Alt text on every image. Verify at 375x667 and 320 wide: no horizontal scroll (`overflow-x` check), no clipped modal. |

#### B. Card + delivery modal

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Luhn check on PAN | Spec | LOW | Strip spaces first; pure function in contracts or web util, 100% unit tested. |
| Brand detection VISA / MasterCard with logo | Spec | LOW | VISA: starts with 4. Mastercard: 51-55 OR 2221-2720 (the 2-series). Do the range check on the first 6 digits numerically, not with a naive `^5[1-5]` regex only. Show logo as soon as the prefix is decisive (1 digit for VISA, 2 for 51-55, 4 for 2221-2720). Unknown brand: neutral icon, and reject on submit with "Only VISA and MasterCard are accepted". |
| PAN length by brand (16 for both; VISA legacy 13/19 not worth it) | Detail | LOW | Accept 16 only and say so; simpler and defensible. |
| Input formatting: PAN grouped `#### #### #### ####`, expiry `MM/YY` auto-slash, CVC digits only | Expected in any modern checkout | MEDIUM | Hand-write formatters; preserve caret position when editing mid-string (the classic bug). Strip non-digits on paste. Do not use `type="number"` (strips leading zeros, spinners). |
| Expiry validation: month 01-12, not in the past (current month still valid), year within sane range (<= +20y) | Spec | LOW | Compare against injected clock for testability. |
| CVC 3 digits (VISA/MC are always 3; spec says 3-4, so accept 3-4 when brand unknown, 3 when VISA/MC) | Spec | LOW | Keep consistent with the sandbox page ("3 digit CVC"). |
| Card holder name: required, letters/spaces/accents/hyphen/apostrophe, 2+ chars, uppercase-insensitive | Spec | LOW | Allow `ñ`, accents. Trim and collapse spaces. |
| Correct input attributes | Detail, a11y, mobile UX | LOW | PAN: `inputmode="numeric"` `autocomplete="cc-number"`; expiry: `inputmode="numeric"` `autocomplete="cc-exp"`; CVC: `inputmode="numeric"` `autocomplete="cc-csc"`; holder: `autocomplete="cc-name"`; add `autocapitalize="characters"` or `off` and `spellcheck="false"`. Delivery: `autocomplete` `name`, `email`, `tel`, `address-line1`, `address-level2`, `address-level1`, `postal-code` (if used). `type="email"` + `inputmode="email"`, `type="tel"` + `inputmode="tel"`. Never use `autocomplete="off"` on card fields (hurts autofill and a11y). |
| Validation timing: validate on blur, then live after first error; full validation on submit; focus first invalid field | Expected | MEDIUM | Do not show errors while the user is mid-typing for the first time. Do not disable the submit button as the only feedback (users cannot tell why); prefer enabled button + inline errors. |
| Error messages: specific, adjacent, in Spanish or English consistently (pick one UI language; spec text is English "Pay with credit card") | Detail | LOW | E.g. "Card number is not valid", "Card has expired", "CVC must be 3 digits". One i18n-free constants file; keep tone uniform. |
| Accessibility basics | "Attention to detail" | MEDIUM | Visible `<label for>` on every field (not placeholder-only); `aria-invalid`, `aria-describedby` pointing to the error element; error container `role="alert"` or an `aria-live="polite"` region for the summary; `required` semantics; visible focus ring; touch targets >= 44px; color contrast >= 4.5:1; never convey error by color alone. |
| Modal a11y: use native `<dialog>` + `showModal()` (gives focus trap, inert background, Esc, top layer) or hand-rolled equivalent | Detail | MEDIUM | Needs `aria-labelledby`, initial focus on first field (or heading), return focus to the trigger on close, Esc closes (with confirm if the form is dirty is optional), body scroll lock, backdrop click closes. jsdom has limited `<dialog>` support, so polyfill methods in the Jest setup. Modal must scroll internally on 375x667 (`max-height: 100dvh`, `overflow-y:auto`), with sticky action bar. |
| Acceptance checkbox(es) + link to terms and personal-data policy | Required by the provider before creating a transaction | MEDIUM | See section D. Must be unchecked by default, link opens in a new tab with `rel="noopener noreferrer"`, label wording clear, error if unchecked. |
| Delivery fields (see section E) with validation | Spec | MEDIUM | |
| Double-submit protection (disable and show spinner while tokenizing/submitting) | Real-world must | LOW | Also send an idempotency key (section G). |

#### C. Summary in a Material backdrop

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Backdrop pattern: back layer (the product/card+delivery context, or a header with actions) and a front layer sheet containing the summary; front layer slides over the back layer, which remains partly visible | Spec names the component | MEDIUM-HIGH | See "Backdrop implementation" below. |
| Summary lines: product x qty, base fee (fixed), shipping fee (fixed), total, masked card (brand + last 4), delivery city/address, Pay button | Spec | LOW | Display amounts from a server quote, not client arithmetic alone (or compute client-side for display and let server be the authority; show server total on the final screen and flag mismatch). Prefer a `POST /quotes`-less approach: fees come from `GET /config` or are returned in the product response; keep it simple. |
| "Edit" affordance back to the modal | Expected | LOW | Without losing the typed state (but the PAN is already tokenized, so editing the card means re-tokenizing: ask for the card again). |
| Pay button states: idle / processing / disabled, with `aria-busy` | Detail | LOW | |

##### Backdrop implementation (Material pattern, no MUI)

Material "Backdrop" = a **back layer** (surface behind, holds secondary content/actions) and a **front layer** (the main content sheet) that sits on top, offset down and revealing a strip of the back layer; toggling slides the front layer. In this flow: back layer shows the order context (product thumb, name, qty, delivery and masked card, with an Edit action); front layer holds the fee breakdown, the total and the Pay button, anchored to the bottom.

- Markup: container `position: relative; min-height:100dvh`; back layer `<section aria-label="Order details">`; front layer `<section role="region" aria-label="Payment summary">` with `position: fixed/absolute; inset-inline:0; bottom:0; transform: translateY(var(--offset))`, `border-radius` top corners, elevation via `box-shadow` token.
- Expand/collapse via a real `<button aria-expanded aria-controls>` (handle with a chevron); transition with `transform` only, honor `prefers-reduced-motion: reduce`.
- When the front layer is expanded and covers the back layer, mark the back layer `inert` (not `aria-hidden` alone) so focus does not reach hidden controls; when collapsed, front layer content that is off-screen should also be `inert`.
- Keep Pay button reachable without scrolling at 375x667; use `env(safe-area-inset-bottom)` padding for notched phones.
- Do NOT implement as a plain modal or bottom-sheet and call it a backdrop; evaluators who know the pattern will look for two layers.

#### D. Provider flow

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Tokenize card from the browser with the public key; only token goes to the API | Spec + PCI scope | MEDIUM | `POST {provider}/tokens/cards` with number (digits only), cvc, exp_month (2 digits), exp_year (2 digits), card_holder. Response gives token id plus brand and last_four, which should be used for UI display (cross-check with local detection). Base URL and key come from build-time env vars (the public key is meant to be public; the base URL is still config, not source). Never log request bodies. |
| Fetch merchant acceptance tokens at modal open (public endpoint using the public key) | Required to create a transaction | MEDIUM | Response includes two presigned items: terms acceptance (token + permalink) and personal-data authorization (token + permalink). Both tokens expire; fetch at checkout time, refetch if the user lingers or the provider rejects. Alternative: do it in the API (`GET /checkout/acceptance`) to keep provider URLs server-side; spec says the API "obtains the acceptance token", so server-side fetch is the project's chosen path. Front still needs the permalinks to render the links, so expose them via the API. |
| Show acceptance checkbox(es) with links before Pay | Provider requirement | LOW-MED | Provider supports two acceptances (terms; personal data). Safest: two checkboxes, both required. Verify in docs at implementation time whether the personal-data one is mandatory for this merchant (flag as research item). |
| Installments field (integer 1-36) for cards | Provider requires `installments` in the payment method for cards | LOW | Simplest correct behavior: a selector defaulting to 1 (Colombia users expect a "Cuotas" choice). Minimum: send `1` and do not show it. Differentiator: show a select 1,2,3,6,12,24,36 and show it in the summary. Fees do not change with installments, so no interest math. |
| Integrity signature computed on the server | Spec | LOW-MED | SHA-256 over `reference + amount_in_cents + currency (+ expiration_time) + integrity_secret`, hex. Must be computed server-side using the secret from Secrets Manager; unit-test with a known vector. |
| Transaction creation on server with token, acceptance token(s), customer email, reference, amount in cents, currency COP, `customer_data`, `shipping_address` | Spec | MEDIUM | `reference` unique per attempt (e.g. UUID/ULID persisted with the PENDING record). |
| Status handling: PENDING, APPROVED, DECLINED, VOIDED, ERROR | Spec | MEDIUM | Final screen mapping below. Anything unrecognized from the provider maps to ERROR defensively. |
| Polling from the front with backoff until final | Spec + 29s gateway limit | MEDIUM | Poll `GET /transactions/:id` every ~2s, back off to ~5s, cap at e.g. 2-3 minutes; on timeout show "Still processing" with a "Check again" button (do not declare failure, since stock stays reserved until resolved). Stop on unmount/route change; abort in-flight requests. Pause when tab hidden is optional. |
| Reservation expiry for stuck PENDING | Without it stock leaks forever | MEDIUM | Either rely on webhook or add a scheduled sweep (EventBridge + Lambda) / on-read reconciliation that queries the provider for PENDING older than N minutes then releases. At minimum, `GET /transactions/:id` reconciliation covers it when someone looks. Flag for the stock-integrity phase. |

Final-screen presentation per status:

| Status | Headline/tone | Detail shown | Actions |
|--------|---------------|--------------|---------|
| APPROVED | Success, green + check icon (plus text, not color only) | Reference, provider transaction id, amount, qty, product, masked card, delivery address, delivery status | "Back to products" (refetches stock) |
| DECLINED | Error: "Your card was declined" (provider's reason code is not reliably user-friendly; show neutral message) | Reference, amount, nothing charged | "Try another card" (returns to modal with delivery data prefilled; token is single-use so card must be re-entered), "Back to products" |
| ERROR | "Something went wrong, you were not charged" (only say that if confirmed; otherwise "we could not confirm") | Reference | "Try again", "Back to products" |
| VOIDED | "Payment was voided / cancelled" | Reference | "Back to products" |
| PENDING (transient) | Spinner + "Confirming your payment, do not close this page" in `aria-live="polite"`/`role="status"` | Reference | None (or cancel-view) |

Note: in the provider sandbox, any card other than the two documented test cards yields ERROR (documented), which is a good way to exercise the ERROR UI.

Sandbox test cards (public, from the provider's sandbox docs; fine for README): approved `4242 4242 4242 4242`, declined `4111 1111 1111 1111`; any future expiry, any 3-digit CVC; any other number ends in ERROR. Both are VISA-range, so a MasterCard test requires only that the local brand detection and Luhn pass (the provider will return ERROR for MC numbers not in its list); unit-test MC detection with network-standard numbers, e.g. `5555 5555 5555 4444` and a 2-series like `2223 0000 4841 0010`, and do not claim they are approved by the provider.

#### E. Delivery data (Colombia)

| Field | Validation | Notes |
|-------|------------|-------|
| Full name | 2+ chars, letters/accents/spaces | `autocomplete="name"`; provider `customer_data.full_name` |
| Email | RFC-pragmatic regex or `type=email` + Zod `.email()`, lowercase and trim | Customer upsert key |
| Phone | Colombian mobile: 10 digits starting with 3 (`^3\d{9}$`); accept optional `+57`/`57` prefix and strip spaces/dashes; store as `+57XXXXXXXXXX` or digits plus prefix field | Provider expects phone digits plus separate prefix in some fields; verify at integration time. Show a fixed "+57" adornment and take 10 digits. Landlines (7-8 digits + city code) are out of scope; say so in the error text. |
| Legal id type and number | Types: CC (cédula de ciudadanía), CE (extranjería), NIT, PP (pasaporte), TI (tarjeta de identidad) at least; number 5-15 alphanumerics (digits for CC/NIT/TI) | The provider's `customer_data` accepts `legal_id` and `legal_id_type`; it is optional in the API but is what real Colombian checkouts collect; recommend collecting (differentiator in realism) with a type select defaulting to CC. Moderate cost. |
| Department (departamento) + City (municipio) | Dependent selects; seeded static JSON list (DANE) for at least major departments; or a free-text city with `autocomplete="address-level2"` | Full DANE list (33 departments, ~1100 municipalities) is heavy; recommend a trimmed static list of ~30-60 main cities grouped by department, in a lazy-loaded JSON, and document the choice. Country fixed "CO". |
| Address line | 5-120 chars, must contain a digit (Colombian addresses: "Calle 10 # 5-23", "Cra 7 No. 32-16") | Allow `#`, `-`, `.`, `,`, `°`. Add optional "Apartment / tower / notes" line (`address_line_2` equivalent). |
| Postal code | Optional, 6 digits | Colombia's postal code is rarely used; make optional or omit. Omit is acceptable. |

Rule: validate with one shared Zod schema in `packages/contracts` used by form and API, so front and back cannot diverge; API returns 422 with per-field errors on violation.

#### F. Resilience on refresh

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Persist Redux state with an allow-list (redux-persist with `whitelist`/transform, or a small custom `localStorage`/`sessionStorage` middleware) | Spec | MEDIUM | `sessionStorage` is preferable for checkout state (dies with the tab, smaller exposure), or `localStorage` with a TTL; pick one and justify in README. Version the persisted schema and drop on mismatch. |
| Persist: selected product id, quantity, current step, delivery form values (non-sensitive), card token + brand + last4 (token is single-use and short-lived; treat as droppable), transaction id/reference/status | Resume | LOW | |
| NEVER persist: PAN, CVC, expiry (also treat as sensitive), raw form card fields; do not put card values in Redux at all (keep in local component state, tokenize, then discard); no card data in logs, URLs or error reports; acceptance tokens (expire) | Hard rule | LOW (discipline) | Add a unit test asserting the persisted payload contains no card fields; add a lint/grep check. Mark card inputs so password managers and session replay tools do not capture them. |
| Resume on refresh at the right screen: step in {product, modal, summary, result}; if the persisted step is `summary` but the token is expired or missing, send the user back to the card form with delivery data prefilled | Spec | MEDIUM | Reconcile with server: always trust server transaction status over persisted. |
| Resume PENDING: on boot, if persisted transactionId exists and status is not final, restart polling and show the processing screen | Spec | MEDIUM | Poll must be idempotent and not create a second transaction. After final, clear checkout state but keep nothing sensitive; "Back to products" refetches. |
| Deep link safety: refreshing the result screen of a finished transaction fetches `GET /transactions/:id` and renders it again | Nice and cheap | LOW | Route like `/checkout/result/:transactionId` or state-based; either is fine. Keep the browser Back button sane (do not return to an already-paid summary; replace history). |

#### G. API

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Resources and methods | Rubric (20 pts) | MEDIUM | `GET /products`, `GET /products/:id` (200, 404); `POST /customers` (201 created, 200 if existing by email, 400/422), `GET /customers/:id`; `POST /transactions` (201, 409 insufficient stock or duplicate idempotency conflict, 422 validation, 502 provider failure), `GET /transactions/:id` (200, 404); `GET /deliveries/:id` and `GET /transactions/:id/delivery` or `GET /deliveries?transactionId=` (200, 404); `POST /webhooks/payment-events` (200 always after valid checksum, 401/403 invalid checksum). Add `GET /health` (200). Use `PATCH`/`PUT` only where semantically real: e.g. `POST /transactions/:id/cancel` is not required; do not invent endpoints solely to show verbs. If "distinct HTTP methods" is scored, the webhook POST, upsert via `PUT /customers/:email`-style is optional; the safest legitimate extra is `PATCH /deliveries/:id` for status transitions only if the domain needs it (probably it does not, delivery status is derived). Note this tension in the roadmap. |
| Status codes | Rubric | LOW | 200/201/400 (malformed JSON or bad params)/404/409 (stock or state conflict)/422 (semantic validation)/429 (throttle)/502 (provider error)/504 optional. Be consistent about 400 vs 422 and document in Swagger. |
| Uniform error envelope | Spec | LOW | e.g. `{ "error": { "code": "INSUFFICIENT_STOCK", "message": "...", "details": [{ "field": "...", "message": "..." }], "requestId": "..." } }`; machine-readable `code` enum in contracts; never leak stack traces or provider raw bodies. |
| Server-side recomputation of total | Spec | LOW | Reject or ignore client amount; compute from product price x qty + fees. |
| Idempotency for `POST /transactions` via `Idempotency-Key` header | Differentiator-leaning; real payments API standard | MEDIUM | Store key to transaction mapping with conditional put; same key and same payload returns the original response (200/201 with same body), same key and different payload returns 422/409. Protects against double-click and retry on flaky mobile. Strongly recommended given "never oversell". |
| Atomic stock reservation (conditional update `stock >= qty`) and idempotent outcome application (TransactWrite with condition on current status = PENDING) | Core value | HIGH | Already specified in PROJECT.md. Test the double-webhook plus poll race. |
| Webhook: verify checksum, respond fast, idempotent | Spec | MEDIUM | Compare with constant-time equality; return 200 for already-final transactions; ignore unknown references. Provider retries on non-2xx. |
| Input validation with unknown-field rejection (Zod `.strict()`), body size limit, type coercion off | OWASP/real cases | LOW | |
| Swagger/OpenAPI public with examples and error schemas | README item | MEDIUM | NestJS swagger from decorators or generated from Zod; serve from the deployed API; include security-free (no auth) note. |
| Pagination | Not needed (3-5 products) | - | Explicitly state in README why omitted. |

#### H. Cross-cutting evaluator-visible basics

| Feature | Complexity | Notes |
|---------|------------|-------|
| No horizontal overflow at 320/375 px; no clipped modals; long names/addresses wrap (`overflow-wrap:anywhere`) | LOW-MED | Test with long strings and larger OS font size. |
| Works in Chromium/Firefox/WebKit | MEDIUM | Watch `dvh` fallback (`vh`), `inert`, `<dialog>` support (all current evergreen browsers fine), `:has()` use. |
| Design tokens as CSS custom properties; flexbox/grid; no CSS framework | LOW-MED | Spec bonus (10). |
| Basic error boundary and network-failure messaging (offline, API 5xx) | LOW | |
| Console clean: no errors/warnings in the deployed app | LOW | Evaluators open devtools. |

### Differentiators (earn bonus / "attention to detail")

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Idempotency-Key on `POST /transactions` (see above) | Shows payments-domain maturity | MEDIUM | Also useful for webhook-vs-poll duplicates. |
| Installments selector shown and echoed in summary and result | Colombian realism | LOW | |
| Legal id type + number collected and passed as customer data | Realistic for Colombia; provider supports it | LOW-MED | |
| Dependent department to city selects from static DANE subset | Real-world delivery data quality | MEDIUM | |
| Caret-safe formatting plus paste handling plus Backspace across spaces | Visible polish when graders type | MEDIUM | |
| Brand logo swap with accessible name (`role="img"` + `aria-label="Visa"`), plus card-number field adornment | Polish | LOW | |
| Focus management: error summary focus, return focus to the trigger, move focus to the result heading on route/screen change; `aria-live` announcements for status changes | A11y depth | MEDIUM | |
| `prefers-reduced-motion`, `prefers-color-scheme` tokens | CSS bonus | LOW | Dark mode optional; reduced-motion cheap. |
| Reconciliation on read plus scheduled sweep releasing stale PENDING reservations | Shows understanding of failure modes | MEDIUM | |
| Request correlation id (`X-Request-Id`) in responses, logs and error envelope | Debuggability | LOW | Do not log card data or tokens. |
| Skeleton loaders with reserved dimensions (zero CLS), Lighthouse >= 90 mobile with numbers in README | Backs the image rubric with evidence | LOW-MED | |
| Contract tests: Zod schemas shared; Swagger generated from the same source | Strong clean-code story | MEDIUM | |
| Demo seed note in README with sandbox test cards and expected outcome table (approved/declined/other leads to ERROR) | Helps graders; avoids false "bug" reports | LOW | Public numbers only. |
| Result screen shows delivery record (id, status "Pending shipment"), with copy-able reference | Completes "deliveries" resource visibly | LOW | |
| Optional E2E (Playwright, 3 browsers) covering happy path and refresh-on-PENDING | Backs the cross-browser bonus | MEDIUM | Spec says only if time remains; mock the provider at network level. |
| Security headers verified (Observatory A) and CSP tuned with `connect-src` allowing only own API and provider API; `frame-ancestors 'none'` | Rubric bonus | MEDIUM | Provider URLs live in config, not committed in docs. |

### Anti-Features (deliberately do not build)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Persisting PAN/CVC/expiry anywhere (Redux, storage, logs, API) | "Resume the form after refresh" | Violates hard rule and PCI scope; instant disqualification-grade | Persist token + brand + last4 only; ask for the card again if the token is gone |
| Sending raw card to the API and tokenizing server-side | Simpler to validate on the server | Brings PAN into backend, logs, Lambda memory | Browser tokenization with the public key |
| Trusting the client-provided amount | Less server code | Price tampering | Server recomputes from product, qty, fixed fees |
| Third-party card libraries or UI kits (react-credit-cards, MUI, Tailwind) | Faster | Breaks "own CSS" bonus, adds bundle weight and a11y unknowns; Redux/React-only stack rule | Small in-house formatters and brand table |
| Accounts, login, saved cards, "remember me" | Typical e-commerce | Out of scope; PCI and auth surface | Email-keyed customer upsert |
| Multi-product cart, coupons, taxes engine, shipping by city | Looks complete | Scope blowup; spec is single product | Fixed fees from server config |
| Other payment methods (PSE, Nequi, etc.) | Colombian market realism | Spec says card only | Mention in README roadmap |
| Redirect/3DS challenge flows, `redirect_url` result pages | Provider supports them | Not needed for sandbox cards; adds flow states | Keep inline polling; note as future work |
| Long-held Lambda waiting for the final status | Simpler front | API Gateway 29s limit, cost | Front polling plus webhook |
| `autocomplete="off"` on card fields, `type="number"` for PAN/CVC, placeholder-only labels, disabled-only submit as validation | Common shortcuts | Hurts autofill, a11y, mobile UX | Attributes listed in section B |
| Showing raw provider error text or HTTP bodies to users | Easy debugging | Leaks internals, inconsistent copy | Map to own error codes and messages |
| Pagination, filters, search, product CRUD endpoints | "Complete API" | Spec excludes; 3-5 products | Document the decision |
| Custom crypto, home-made rate limiter in Lambda | Bonus chasing | Bug risk | API Gateway throttling plus usage plan; Helmet |
| Coverage-padding tests (snapshot everything, trivial assertions) or lowering thresholds | Hit 80% | Reviewers read tests; hurts clean-code score | Test domain logic and use cases first, Result chains, reducers/selectors, validators |
| Committing real-looking keys, sandbox URLs or the provider/company name in docs, tests, fixtures, Swagger examples, comments | Convenience | Hard rule; hook will reject | Env vars and neutral wording ("payment provider") everywhere, including fixtures |

## Feature Dependencies

```
Shared Zod contracts (packages/contracts)
    ├──required by──> Delivery form validation (web)
    ├──required by──> API request validation + error envelope codes
    └──required by──> Swagger schemas

Product API + seed (stock)
    └──required by──> Product screen ──> Quantity selector
                                          └──required by──> POST /transactions (reservation)

Card validators (Luhn, expiry, CVC, brand table)
    └──required by──> Card form ──> Tokenization (public key, env config)
                                        └──required by──> Summary screen (brand/last4 display)
                                              └──required by──> Pay (POST /transactions)

Acceptance tokens (server fetch + permalinks exposed)
    ├──required by──> Acceptance checkboxes (modal)
    └──required by──> Provider transaction creation

POST /transactions
    ├──requires──> Customer upsert (email) + server-side total + stock reservation (conditional write)
    ├──requires──> Integrity signature (secret in Secrets Manager)
    └──produces──> PENDING + reference
                       ├──> GET /transactions/:id (reconcile with provider) ──> Front polling
                       ├──> Webhook (checksum) ──────────────────────────────┐
                       └──> Idempotent outcome (TransactWrite) <─────────────┘
                                ├──APPROVED──> Delivery created + stock committed
                                └──other final──> Stock released

Redux persist allow-list ──requires──> Card state kept out of Redux
Resume PENDING polling ──requires──> persisted transactionId + idempotent GET + outcome idempotency
Final screen ──requires──> status mapping + delivery fetch ──> Back to product ──requires──> stock refetch

Backdrop component ──enhances──> Summary screen (independent of API; can be built early)
Idempotency-Key ──enhances──> POST /transactions (double-click, retry); conflicts with nothing
Stale-PENDING sweep ──enhances──> stock integrity (needs provider query port)
```

### Dependency Notes

- **Contracts before everything:** schema and error-code enums are consumed by both sides; build first.
- **Tokenization needs acceptance tokens only at transaction creation, not at tokenization:** the checkbox UI needs permalinks earlier (modal open), so expose an acceptance endpoint early.
- **Outcome idempotency is the keystone:** webhook, poll reconciliation and the sweep all call the same use case; build and test it before wiring any trigger.
- **Persistence depends on card state design:** decide up front that card fields live only in component state, otherwise the persist allow-list becomes fragile.
- **Result screen depends on delivery:** delivery is only created on APPROVED; the UI must handle its absence for other statuses.
- **Brand detection and sandbox:** sandbox official cards are both VISA-range; MasterCard behavior can be validated locally only (unit tests), not end-to-end with approval.

## MVP Definition

### Launch With (v1) (everything here maps to rubric points)

- [ ] Contracts, seed, product list/detail with fast images and bounded quantity — flow + image rubric
- [ ] Card form with Luhn/expiry/CVC/holder/brand, formatting, attributes, a11y, native-dialog modal — flow + detail
- [ ] Delivery form (name, email, phone `+57`, department/city, address, legal id) validated with shared Zod
- [ ] Tokenization + acceptance checkboxes + installments (default 1) + backdrop summary
- [ ] POST /transactions with server total, reservation, signature, provider call; GET with reconciliation; webhook; idempotent outcome; delivery creation
- [ ] Final screen for all 4 statuses + PENDING processing view + polling with backoff and timeout state
- [ ] Persist allow-list + resume PENDING + stock refetch on return
- [ ] Error envelope, correct status codes, Swagger, throttling/CORS/headers
- [ ] Jest >80% enforced in CI, README with sandbox test cards and expected outcomes

### Add After Core Works (v1.x)

- [ ] Idempotency-Key header (promote to v1 if time allows; it is cheap relative to its signal)
- [ ] Installments selector UI beyond default
- [ ] Stale PENDING sweep
- [ ] Dependent department/city selects if v1 used free-text city
- [ ] Playwright smoke across three engines

### Future Consideration (v2+)

- [ ] Other payment methods, 3DS redirect flows, accounts and order history, per-city shipping, i18n

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Card validation + brand + formatting | HIGH | MEDIUM | P1 |
| Tokenization in browser | HIGH | MEDIUM | P1 |
| Acceptance checkbox + links | HIGH (blocking) | LOW-MED | P1 |
| Server total + atomic reservation + outcome idempotency | HIGH | HIGH | P1 |
| Polling + resume PENDING | HIGH | MEDIUM | P1 |
| Backdrop summary (two-layer, accessible) | HIGH (named in spec) | MEDIUM-HIGH | P1 |
| Final status screens (4 + pending) | HIGH | MEDIUM | P1 |
| Persist allow-list | HIGH | MEDIUM | P1 |
| Images (avif/webp/srcset/dimensions) | MEDIUM | LOW-MED | P1 (5 pts) |
| Modal a11y (focus trap, Esc, labels, aria-live) | MEDIUM | MEDIUM | P1 (detail) |
| Webhook with checksum | MEDIUM-HIGH | MEDIUM | P1 |
| Idempotency-Key | MEDIUM | MEDIUM | P2 |
| Legal id + dependent city selects | MEDIUM | MEDIUM | P2 |
| Installments selector | LOW-MED | LOW | P2 |
| Stale PENDING sweep | MEDIUM | MEDIUM | P2 |
| Request-id correlation | LOW | LOW | P2 |
| Playwright cross-browser | LOW (spec optional) | MEDIUM | P3 |
| Dark mode | LOW | LOW | P3 |

## Competitor / Reference Analysis

| Feature | Typical hosted checkouts | Provider's own widget | Our Approach |
|---------|-------------------------|-----------------------|--------------|
| Card form | Single field group, auto-format, brand icon | Hosted iframe (out of spec) | Own inputs, own tokenization call (spec requires) |
| Terms acceptance | Footer link | Built into widget | Explicit checkbox(es) + permalinks from the merchant endpoint |
| Result | Redirect to status page | Redirect with transaction id | In-app status screen from polling, with reference |
| Order summary | Right column / drawer | n/a | Material backdrop (front/back layers) |

## Sources

- Provider sandbox test data page, Colombia (official docs; fetched): approved and declined test card numbers, "any future expiry and 3 digit CVC", any other card yields ERROR. Confidence HIGH for those facts.
- Provider API behavior (merchant acceptance tokens, tokenization body, transaction body with `installments`, `customer_data.legal_id_type`, `shipping_address`, signature composition, statuses PENDING/APPROVED/DECLINED/VOIDED/ERROR): prior knowledge plus `.planning/PROJECT.md`; the quick-start page fetched did not list field details. Confidence MEDIUM; re-verify field names and legal id enum at integration time.
- Card network ranges: VISA prefix 4; Mastercard 51-55 and 2221-2720 (ISO/IEC 7812 IIN allocation; widely documented). Confidence HIGH.
- Material Design "Backdrop" component (back layer/front layer) and WAI-ARIA Authoring Practices (dialog/modal, live regions); HTML autocomplete tokens `cc-number`, `cc-exp`, `cc-csc`, `cc-name`. Confidence HIGH (standards), from prior knowledge, not re-fetched.
- `.planning/PROJECT.md` scoring rubric and constraints.

---
*Feature research for: mobile-first card-payment checkout challenge*
*Researched: 2026-12-15*
