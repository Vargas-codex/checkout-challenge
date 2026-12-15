# Architecture Research

**Domain:** Card-payment checkout (React/Redux Toolkit SPA + NestJS hexagonal API on Lambda + DynamoDB + external payment provider, AWS CDK)
**Researched:** 2026-12-15
**Confidence:** MEDIUM-HIGH. The internal design (hexagonal, ROP, DynamoDB, CDK) is HIGH, from well-established patterns and the locked decisions. The provider wire details (field names, checksum recipe, webhook registration) come from prior knowledge of the provider's public docs and were NOT re-verified in this pass, so they are MEDIUM. Verify them with a sandbox probe in the provider-adapter phase (see "Verify in phase").

Hard rules honored: no provider or company name, no URLs of the provider, no keys. Everything provider-related is "the provider" and read from env / SSM.

---

## 1. System Overview

```
 Browser (SPA, React + RTK)                           AWS
┌───────────────────────────────┐   HTTPS   ┌──────────────────────────────────────────┐
│ UI (feature folders)          │           │ CloudFront (single public origin)        │
│  catalog / checkout / tx      │──────────▶│  /*      -> S3 (OAC)  + security headers │
│ Redux store (+ sessionStorage │           │  /api/*  -> API Gateway REST (no cache)  │
│  whitelist)                   │           └───────────────┬──────────────────────────┘
│ Ports: ApiClient, Tokenizer   │                           │
└───────┬───────────────────────┘                  ┌────────▼─────────┐   ┌─────────────────────┐
        │ (a) tokenize card with PUBLIC key        │ Lambda (Nest)    │──▶│ DynamoDB (1 table)  │
        │     directly to the provider             │  controllers     │   └─────────────────────┘
        ▼                                          │  use cases       │   ┌─────────────────────┐
┌───────────────────┐   (b) create/get tx (PRIVATE │  adapters        │──▶│ SSM SecureString    │
│ Payment provider  │◀─────key, server only)───────│                  │   │ (3 keys)            │
│ (sandbox)         │──────(c) signed webhook─────▶│                  │   └─────────────────────┘
└───────────────────┘                              └────────▲─────────┘
                                                   EventBridge rate(5 min) -> sweep Lambda (same code, other handler)
```

Key idea: the browser only ever sees the provider's PUBLIC key; the PAN/CVC go browser -> provider and never touch the API. The API only receives the token, brand and last4.

### Component Responsibilities

| Component | Responsibility | Talks to |
|-----------|----------------|----------|
| `apps/web` | UI, form validation, card tokenization, polling, Redux state, persistence | API (via `ApiClient` port), provider (tokenizer port only) |
| `packages/contracts` | Zod schemas + inferred types: requests, responses, status enum, error body | imported by web and api (never by api `domain`/`application`) |
| `apps/api` controllers | HTTP <-> use case translation, Zod validation, Swagger | use cases only |
| Application use cases | Orchestration, returns `Result` | domain + ports |
| Domain | Entities, value objects, state machine, pricing rule | nothing |
| Infrastructure adapters | DynamoDB repositories, HTTP provider client, clock, id generator, config/secrets | AWS SDK, `fetch`, ports they implement |
| Sweep handler | Releases stale PENDING reservations | same use cases (`ExpirePendingTransactions`) |
| `infra` (CDK) | Data / Api / Web stacks | n/a |

---

## 2. Backend: hexagonal layout (NestJS)

### Folder structure

```
apps/api/src/
├── shared/                          # shared kernel (no Nest imports in domain/ and application/)
│   ├── domain/
│   │   ├── result.ts                # Result<T,E>, ok, err, helpers
│   │   ├── async-result.ts          # AsyncResult<T,E>
│   │   ├── money.ts                 # Money (integer cents, currency)
│   │   ├── email.ts                 # Email VO (normalized)
│   │   └── domain-error.ts          # base tagged error shape
│   ├── application/ports/
│   │   ├── clock.port.ts            # Clock { now(): Date }
│   │   └── id-generator.port.ts     # IdGenerator { next(prefix): string }
│   └── infrastructure/
│       ├── system-clock.ts
│       ├── uuid-id-generator.ts
│       ├── dynamo/                  # DocumentClient factory, table name, key helpers, error mapper
│       ├── config/                  # env + SSM secret loader (cached per cold start)
│       └── http/                    # DomainErrorFilter, error->HTTP map, ZodValidationPipe, Helmet setup
├── modules/
│   ├── products/
│   │   ├── domain/        product.ts, stock.ts, product.errors.ts
│   │   ├── application/   ports/product.repository.ts   use-cases/{list-products,get-product}.ts
│   │   └── infrastructure/ dynamo-product.repository.ts  products.controller.ts  products.module.ts
│   ├── customers/
│   │   ├── domain/        customer.ts, customer.errors.ts
│   │   ├── application/   ports/customer.repository.ts   use-cases/{upsert-customer,get-customer}.ts
│   │   └── infrastructure/ dynamo-customer.repository.ts customers.controller.ts customers.module.ts
│   ├── transactions/
│   │   ├── domain/        transaction.ts, transaction-status.ts (state machine), card-brand.ts,
│   │   │                  pricing-policy.ts, payment-outcome.ts, transaction.errors.ts
│   │   ├── application/
│   │   │   ├── ports/     transaction.repository.ts, transaction-ledger.port.ts (atomic writes),
│   │   │   │              payment-provider.port.ts
│   │   │   └── use-cases/ create-transaction.ts, get-transaction.ts (sync+apply),
│   │   │                  apply-payment-outcome.ts, handle-payment-webhook.ts,
│   │   │                  expire-pending-transactions.ts
│   │   └── infrastructure/ dynamo-transaction.repository.ts, dynamo-transaction-ledger.ts,
│   │                       http-payment-provider.adapter.ts (+ integrity-signer.ts, webhook-verifier.ts),
│   │                       transactions.controller.ts, webhooks.controller.ts, transactions.module.ts
│   └── deliveries/
│       ├── domain/        delivery.ts (+ deliveryIdFor(txId))
│       ├── application/   ports/delivery.repository.ts   use-cases/{get-delivery,get-delivery-by-transaction}.ts
│       └── infrastructure/ dynamo-delivery.repository.ts deliveries.controller.ts deliveries.module.ts
├── app.module.ts                    # imports the 4 modules + config
├── main.ts                          # local bootstrap
├── lambda.ts                        # API handler (cached Nest app + serverless-express adapter)
└── sweep.handler.ts                 # EventBridge handler (createApplicationContext)
```

Layer rules (enforce with `eslint-plugin-boundaries` or `no-restricted-imports` in CI, since it is a rubric item):
- `domain` imports only `shared/domain`. `application` imports `domain` + ports + `shared`. `infrastructure` imports anything inward.
- Cross-module access only through another module's `application/ports` and `domain` types (e.g. `transactions` use the `ProductRepository` and `CustomerRepository` ports). Never import another module's infrastructure.
- Neither `domain/` nor `application/` imports `@nestjs/*`, `@aws-sdk/*`, `zod` or `packages/contracts`.

### Domain model

| Concept | Shape / rule |
|---------|--------------|
| `Money` | `{ cents: number (safe integer), currency: 'COP' }`; `add`, `multiply(qty)`, `equals`; `Money.of(cents, cur)` returns `Result<Money, InvalidMoney>`. No floats anywhere; COP amounts sent to the provider are `cents = pesos * 100`. |
| `Email` | `Email.create(raw): Result<Email, InvalidEmail>`; trim + lowercase (the normalized form is the upsert key). |
| `CardBrand` | `'VISA' \| 'MASTERCARD'` (brand is informational: detected by the front, validated here as an enum; unknown brands are rejected with 422). |
| `Quantity` | `Quantity.create(n, {max}): Result<Quantity, QuantityOutOfRange>` (1..MAX_PER_ORDER). Stock check is a separate rule (done atomically in the DB). |
| `PricingPolicy` | Pure: `total(unitPrice: Money, qty: Quantity, fees: {base: Money; delivery: Money}) -> Breakdown{product, base, delivery, total}`. Fees injected from config. |
| `TransactionStatus` | `PENDING -> APPROVED \| DECLINED \| ERROR \| VOIDED`. Terminal states have no outgoing transitions. |
| `Transaction` | `id` (also the provider `reference`), `status`, `productId`, `quantity`, unit price, `breakdown`, `customerId`, `delivery snapshot`, `card {brand,last4}`, `providerTransactionId?`, `failureReason?`, timestamps. |
| `PaymentOutcome` | `{ status: Exclude<TransactionStatus,'PENDING'>, providerTransactionId, reason? }` |
| `Delivery` | created on APPROVED only: `id = deliveryIdFor(txId)`, `status: 'PENDING_SHIPMENT'`, address snapshot, customerId. |

State machine (pure function, returns Result, idempotent by design):

```ts
// transactions/domain/transaction-status.ts
export type FinalStatus = 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';
export type TransactionStatus = 'PENDING' | FinalStatus;

export type Transition =
  | { kind: 'applied'; next: Transaction }          // PENDING -> final
  | { kind: 'alreadyApplied'; current: Transaction } // same final status again: idempotent no-op
export const applyOutcome = (tx: Transaction, o: PaymentOutcome): Result<Transition, OutcomeConflict> => {
  if (tx.status === 'PENDING') return ok({ kind: 'applied', next: { ...tx, status: o.status, /*...*/ } });
  return tx.status === o.status
    ? ok({ kind: 'alreadyApplied', current: tx })
    : err({ kind: 'OutcomeConflict', txId: tx.id, current: tx.status, incoming: o.status });
};
```

### Ports

```ts
// products
interface ProductRepository { findById(id: ProductId): Promise<Result<Product, ProductNotFound | StorageError>>;
                              list(): Promise<Result<Product[], StorageError>> }
// customers
interface CustomerRepository { upsertByEmail(c: NewCustomer): Promise<Result<Customer, StorageError>>;
                               findById(id): Promise<Result<Customer, CustomerNotFound | StorageError>> }
// transactions
interface TransactionRepository { findById(id, opts?: {consistent: true}): Promise<Result<Transaction, TransactionNotFound | StorageError>>;
                                  attachProviderId(id, providerTxId): Promise<Result<void, StorageError>>;
                                  findStalePending(olderThan: Date, limit: number): Promise<Result<Transaction[], StorageError>> }
// Intent-revealing atomic writes. A generic UnitOfWork is a leaky abstraction on DynamoDB
// (TransactWriteItems is a closed batch, not an open transaction), so the "transactional writer" is this port:
interface TransactionLedger {
  createPendingReservingStock(tx: Transaction): Promise<Result<void, InsufficientStock | DuplicateTransaction | StorageError>>;
  settleApproved(tx: Transaction, delivery: Delivery): Promise<Result<void, AlreadySettled | StorageError>>;
  settleFailed(tx: Transaction): Promise<Result<void, AlreadySettled | StorageError>>; // releases stock
}
interface PaymentProviderPort {
  createCardTransaction(i: { reference: string; amount: Money; customerEmail: Email; cardToken: string }):
    Promise<Result<ProviderTransaction, ProviderUnavailable | ProviderRejected>>;
  getTransaction(providerTxId: string): Promise<Result<ProviderTransaction, ProviderUnavailable | ProviderRejected>>;
  getTransactionByReference(ref: string): Promise<Result<ProviderTransaction | null, ProviderUnavailable>>;
}
interface WebhookVerifier { verify(body: unknown, headerChecksum?: string): Result<PaymentWebhookEvent, InvalidWebhookSignature> }
// shared: Clock, IdGenerator
```

Acceptance tokens, the integrity signature and the HTTP details are encapsulated in `HttpPaymentProviderAdapter` (infrastructure): the domain never knows about "acceptance tokens" or "integrity secret". The adapter fetches acceptance tokens (public key) and signs (`IntegritySigner`) inside `createCardTransaction`.

### Keeping Nest DI out of domain/application

- Use cases are plain classes with constructor-injected ports. No decorators, no `@Injectable()`.
- Injection tokens are plain `Symbol`s declared next to each port (`export const PRODUCT_REPOSITORY = Symbol('ProductRepository')`), which carry no Nest dependency.
- Wiring happens only in `*.module.ts` (infrastructure) with `useFactory`:

```ts
// transactions.module.ts
@Module({
  imports: [ProductsModule, CustomersModule, DeliveriesModule],
  controllers: [TransactionsController, WebhooksController],
  providers: [
    { provide: TRANSACTION_REPOSITORY, useClass: DynamoTransactionRepository },
    { provide: TRANSACTION_LEDGER,     useClass: DynamoTransactionLedger },
    { provide: PAYMENT_PROVIDER,       useClass: HttpPaymentProviderAdapter },
    { provide: ApplyPaymentOutcome,
      inject: [TRANSACTION_REPOSITORY, TRANSACTION_LEDGER, CLOCK],
      useFactory: (repo, ledger, clock) => new ApplyPaymentOutcome(repo, ledger, clock) },
    { provide: CreateTransaction,
      inject: [PRODUCT_REPOSITORY, CUSTOMER_REPOSITORY, TRANSACTION_LEDGER, TRANSACTION_REPOSITORY,
               PAYMENT_PROVIDER, ApplyPaymentOutcome, CLOCK, ID_GENERATOR, PRICING_CONFIG],
      useFactory: (...deps) => new CreateTransaction(...deps) },
  ],
})
export class TransactionsModule {}
```
Adapters may be `@Injectable()` (they are infrastructure). The use-case class itself is the provider token (a class is a valid token with no decoration needed). Unit tests instantiate use cases with in-memory fakes and never load Nest.

### Where Zod plugs in

- `packages/contracts` holds the HTTP-boundary schemas (request bodies, response bodies, `TransactionStatusSchema`, `ApiErrorSchema`) and inferred types.
- Only controllers (infrastructure) use them: a `ZodValidationPipe(schema)` parses the body/params, and a failure becomes a `ValidationError` in the uniform error shape (HTTP 400). The controller maps the parsed DTO to a plain command and calls the use case; the response mapper maps the domain object to the contract's response type.
- The domain re-validates its own invariants through value objects (`Email.create`, `Quantity.create`, `Money.of`). Shape validation (boundary) and invariant validation (domain) are deliberately separate, which is what keeps `domain` free of Zod and of contracts.
- OpenAPI: derive from the same Zod schemas (Zod 4 ships `z.toJSONSchema`; `nestjs-zod`/`zod-openapi` are the usual bridges). Phase-level research item: choose the bridge that supports the installed Zod major.

---

## 3. ROP design

### Result and AsyncResult (minimal, own implementation)

```ts
// shared/domain/result.ts
export type Result<T, E> = Ok<T> | Err<E>;

class Ok<T> {
  readonly ok = true as const;
  constructor(readonly value: T) {}
  map<U>(f: (t: T) => U): Result<U, never> { return new Ok(f(this.value)); }
  flatMap<U, E2>(f: (t: T) => Result<U, E2>): Result<U, E2> { return f(this.value); }
  mapErr<E2>(_f: (e: never) => E2): Result<T, E2> { return this as unknown as Result<T, E2>; }
  tap(f: (t: T) => void): Result<T, never> { f(this.value); return this; }
  match<R>(h: { ok: (t: T) => R; err: (e: never) => R }): R { return h.ok(this.value); }
}
class Err<E> {
  readonly ok = false as const;
  constructor(readonly error: E) {}
  map<U>(_f: (t: never) => U): Result<U, E> { return this as unknown as Result<U, E>; }
  flatMap<U, E2>(_f: (t: never) => Result<U, E2>): Result<U, E | E2> { return this as unknown as Result<U, E | E2>; }
  mapErr<E2>(f: (e: E) => E2): Result<never, E2> { return new Err(f(this.error)); }
  tap(_f: (t: never) => void): Result<never, E> { return this; }
  match<R>(h: { ok: (t: never) => R; err: (e: E) => R }): R { return h.err(this.error); }
}
export const ok  = <T>(v: T): Result<T, never> => new Ok(v);
export const err = <E>(e: E): Result<never, E> => new Err(e);
// helpers: Result.all(results[]), Result.fromThrowable(fn, mapErr)  (adapters use it to convert SDK exceptions)
```

(The generics above are a sketch; the implementer should type the class union so `flatMap` widens the error union `E | E2`. Test the type inference with `expectTypeOf`/tsd-style tests.)

```ts
// shared/domain/async-result.ts: a thin chainable wrapper around Promise<Result<T,E>>
export class AsyncResult<T, E> implements PromiseLike<Result<T, E>> {
  private constructor(private readonly p: Promise<Result<T, E>>) {}
  static of<T, E>(r: Result<T, E> | Promise<Result<T, E>>) { return new AsyncResult(Promise.resolve(r)); }
  map<U>(f: (t: T) => U | Promise<U>): AsyncResult<U, E> { /* await then map */ }
  flatMap<U, E2>(f: (t: T) => Result<U, E2> | Promise<Result<U, E2>> | AsyncResult<U, E2>): AsyncResult<U, E | E2> { /*...*/ }
  mapErr<E2>(f: (e: E) => E2): AsyncResult<T, E2> { /*...*/ }
  tap(f: (t: T) => void | Promise<void>): AsyncResult<T, E> { /*...*/ }
  recover<E2>(f: (e: E) => Promise<Result<T, E2>>): AsyncResult<T, E2> { /* compensate, e.g. release stock */ }
  then(...) { return this.p.then(...); }   // so `await asyncResult` yields Result<T,E>
}
```

Rules: use cases never `throw` for expected failures. Exceptions are reserved for bugs. `try/catch` exists only in adapters (they convert SDK/HTTP exceptions into typed `StorageError`/`ProviderUnavailable`) and in the filter's last-resort 500 path.

### Typed domain errors

Plain tagged unions (no `class extends Error`) so `switch` is exhaustive:

```ts
type DomainError =
  | { kind: 'ValidationError'; issues: Issue[] }
  | { kind: 'ProductNotFound'; id: string } | { kind: 'CustomerNotFound'; id: string }
  | { kind: 'TransactionNotFound'; id: string } | { kind: 'DeliveryNotFound'; id: string }
  | { kind: 'QuantityOutOfRange'; min: number; max: number }
  | { kind: 'InsufficientStock'; productId: string; requested: number }
  | { kind: 'DuplicateTransaction'; id: string }
  | { kind: 'OutcomeConflict'; txId: string; current: string; incoming: string }
  | { kind: 'ProviderRejected'; detail: string } | { kind: 'ProviderUnavailable' }
  | { kind: 'InvalidWebhookSignature' }
  | { kind: 'StorageError'; cause?: unknown };   // never serialized to the client
```

### Errors -> HTTP in exactly one place

`shared/infrastructure/http/error-to-http.ts`: one exhaustive `switch (e.kind)` returning `{ status, code, message }`. Controllers do `return unwrapOrThrow(await useCase.execute(cmd))` where `unwrapOrThrow` throws a single `DomainHttpError(error)` carrying the typed error; a global `DomainErrorFilter` (`@Catch()`) converts it through `errorToHttp` into the uniform body `{ error: { code, message, details?, requestId } }` (schema in contracts). The same filter handles Zod/Nest `HttpException` and unexpected errors (500, generic message, logged with the request id).

| Error kind | HTTP |
|------------|------|
| ValidationError (shape) | 400 |
| QuantityOutOfRange, business-rule violations | 422 |
| ProductNotFound / CustomerNotFound / TransactionNotFound / DeliveryNotFound | 404 |
| InsufficientStock, DuplicateTransaction (different payload), OutcomeConflict | 409 |
| InvalidWebhookSignature | 401 |
| ProviderRejected / ProviderUnavailable | 502 (503 for pure unavailability is also acceptable; pick one and document) |
| StorageError / unknown | 500 |
| throttled by API Gateway | 429 (produced by API Gateway, add a gateway response with the same body shape) |

Success statuses: `POST /customers` 201 on create / 200 on existing; `POST /transactions` 201; duplicate idempotent replay 200; `GET` 200; webhook 200.

### Sample pipeline: CreateTransaction

```ts
execute(cmd: CreateTransactionCommand): AsyncResult<TransactionView, CreateTransactionError> {
  return AsyncResult.of(this.parse(cmd))                                  // Email, Quantity, CardBrand VOs -> Result
    .flatMap(i => this.products.findById(i.productId).map(product => ({ ...i, product })))
    .flatMap(c => this.customers.findById(c.customerId).map(customer => ({ ...c, customer })))
    .flatMap(c => this.price(c))                                          // PricingPolicy -> breakdown (server-side total)
    .flatMap(c => this.buildPending(c))                                   // Transaction entity, id = Idempotency-Key, status PENDING
    .flatMap(c => this.ledger.createPendingReservingStock(c.tx).map(() => c)) // atomic: stock-=qty + put tx
    .flatMap(c => this.provider.createCardTransaction(toProviderRequest(c))   // acceptance token + signature inside adapter
        .map(pt => ({ ...c, pt }))
        .recover(e => this.failAndRelease(c.tx, e)))                     // compensate: ApplyPaymentOutcome(ERROR) then re-emit error
    .flatMap(c => this.repo.attachProviderId(c.tx.id, c.pt.id).map(() => c))
    .flatMap(c => c.pt.isFinal ? this.applyOutcome.execute(c.tx.id, c.pt.toOutcome()).map(toView)
                               : ok(toView(c.tx)));                       // normally returns PENDING
}
```
Idempotent replay: if `createPendingReservingStock` fails with `DuplicateTransaction`, load the existing tx; return it as 200 if the payload matches, else 409.

### Sample pipeline: ApplyPaymentOutcome (the ONE convergence point)

Called by GET sync, webhook and sweep.

```ts
execute(txId: string, outcome: PaymentOutcome): AsyncResult<Transaction, ApplyOutcomeError> {
  return this.repo.findById(txId, { consistent: true })
    .flatMap(tx => assertAmountMatches(tx, outcome))                    // webhook payload amount/currency == stored
    .flatMap(tx => applyOutcome(tx, outcome).map(t => ({ tx, t })))     // domain state machine
    .flatMap(({ tx, t }) => t.kind === 'alreadyApplied' ? ok(t.current)
        : this.persist(t.next, outcome))                                // APPROVED -> ledger.settleApproved(tx, newDelivery) ; else ledger.settleFailed(tx)
    .recover(e => e.kind === 'AlreadySettled'                           // lost the race: someone else applied it
        ? this.repo.findById(txId, { consistent: true })                // reload and return the winner's result (idempotent)
        : Promise.resolve(err(e)));
}
```
`GetTransaction`: load tx; if PENDING and has `providerTransactionId`, `provider.getTransaction(...)`; if the provider status is final, call `ApplyPaymentOutcome`; if the provider call fails, return the stored PENDING (polling retries; never fail the GET because of a transient provider error). `HandlePaymentWebhook`: `verifier.verify` -> look up tx by `reference` (reference == tx id) -> unknown reference: ack 200 no-op -> `ApplyPaymentOutcome`.

---

## 4. DynamoDB data model

### Recommendation: single table, on-demand, with 2 GSIs

Reasoning: the access patterns are known and few, atomic cross-entity writes (stock + transaction + delivery) require `TransactWriteItems`, which works across tables too but is simpler to reason about, test and document in one table. Entity count is tiny, so single-table complexity cost is small. Keep item-key helpers in one file (`keys.ts`) so the layout is documented in code (and in the README).

Table `checkout` (name from env): `PK` (S), `SK` (S). GSI1: `GSI1PK`, `GSI1SK` (customer history). GSI2: `GSI2PK`, `GSI2SK` (sparse index of PENDING transactions, for the sweep). Billing PAY_PER_REQUEST. No Streams needed.

| Entity | PK | SK | Notable attributes |
|--------|----|----|--------------------|
| Product | `CATALOG` | `PRODUCT#<productId>` | name, description, priceCents, currency, imagePath, `stock` (available units), updatedAt |
| Customer | `CUSTOMER#<customerId>` | `PROFILE` | email, name, phone, createdAt, updatedAt |
| Email index (uniqueness) | `EMAIL#<normalizedEmail>` | `CUSTOMER` | customerId |
| Transaction | `TX#<txId>` | `TX` | status, productId, quantity, unitPriceCents, productCents, baseFeeCents, deliveryFeeCents, totalCents, currency, customerId, delivery snapshot, cardBrand, cardLast4, providerTransactionId, failureReason, createdAt, updatedAt, finalizedAt, `GSI1PK=CUSTOMER#<cid>`, `GSI1SK=TX#<createdAt>#<txId>`, `GSI2PK=PENDING` and `GSI2SK=<createdAt>` (the GSI2 attributes exist ONLY while PENDING) |
| Delivery | `DELIVERY#<deliveryId>` | `DELIVERY` | transactionId, customerId, address snapshot, status, createdAt, `GSI1PK=CUSTOMER#<cid>`, `GSI1SK=DELIVERY#<createdAt>#<deliveryId>` |

Design decisions:
- Products live under a fixed `CATALOG` partition so `GET /products` is a strongly consistent `Query` on the base table (not a GSI). This matters: after payment the user returns to the product page and must see the updated stock, and GSIs are eventually consistent. `GET /products/:id` is a consistent `GetItem`. The stock counter is an attribute of the product item (units available now = total minus reserved minus sold).
- The transaction id doubles as the provider `reference` (`txn_<uuid>`). The webhook carries the reference, so the webhook lookup is a plain `GetItem` with no GSI on reference or providerTransactionId. The id is the client's `Idempotency-Key` (UUID, validated) prefixed, which makes `POST /transactions` replay-safe.
- `deliveryIdFor(txId)` is a pure deterministic function (`dlv_` + the tx uuid). So "delivery by transaction" is a `GetItem` with no lookup, and the APPROVED delivery put is naturally idempotent.
- Customer email uniqueness: GSIs cannot enforce uniqueness, so an `EMAIL#...` pointer item is created with `attribute_not_exists(PK)` in the same TransactWrite as the profile put. On conflict, read the pointer, then `UpdateItem` the profile (name/phone/address changes).
- Money is stored as integer cents (Number). Timestamps as ISO-8601 strings (sortable).

### Access patterns

| # | Pattern | Operation |
|---|---------|-----------|
| 1 | Get product | `GetItem(CATALOG, PRODUCT#id, ConsistentRead)` |
| 2 | List products | `Query(PK=CATALOG, SK begins_with PRODUCT#, ConsistentRead)` |
| 3 | Reserve stock | Update with condition inside the create TransactWrite (below) |
| 4 | Create tx + reservation | TransactWrite (below) |
| 5 | Get transaction by id | `GetItem(TX#id, TX)` (consistent when applying outcomes) |
| 6 | Webhook lookup by reference / provider id | `GetItem` (reference == tx id; provider id is stored as a plain attribute only) |
| 7 | Customer by email | `GetItem(EMAIL#e, CUSTOMER)` then `GetItem(CUSTOMER#id, PROFILE)` |
| 8 | Customer by id | `GetItem(CUSTOMER#id, PROFILE)` |
| 9 | Delivery by id | `GetItem(DELIVERY#id)` |
| 10 | Delivery by transaction | `GetItem(DELIVERY#deliveryIdFor(txId))` |
| 11 | Customer's transactions / deliveries (optional endpoint) | `Query GSI1 (CUSTOMER#cid, begins_with TX#|DELIVERY#)` |
| 12 | Stale PENDING sweep | `Query GSI2 (PENDING, GSI2SK < cutoff)` |

### TransactWriteItems (DocumentClient `TransactWriteCommand`)

All three set `ReturnValuesOnConditionCheckFailure: 'ALL_OLD'` on each conditioned item and the adapter inspects `CancellationReasons[i]` by index to map to typed errors. Attribute aliases are used for `status` (reserved word).

1. Create PENDING (index 0 = stock, index 1 = tx):
```
[0] Update { Key:{PK:'CATALOG', SK:'PRODUCT#<pid>'},
      UpdateExpression:'SET stock = stock - :q, updatedAt = :now',
      ConditionExpression:'attribute_exists(PK) AND stock >= :q' }          -> reason[0] => InsufficientStock (or ProductNotFound if item absent)
[1] Put    { Item: txItem(status:'PENDING', GSI2PK:'PENDING', GSI2SK:createdAt, GSI1PK, GSI1SK ...),
      ConditionExpression:'attribute_not_exists(PK)' }                      -> reason[1] => DuplicateTransaction (idempotent replay)
```
2. APPROVED (index 0 = tx, index 1 = delivery):
```
[0] Update { Key:{PK:'TX#<id>', SK:'TX'},
      UpdateExpression:'SET #s = :approved, providerTransactionId = :pid, finalizedAt = :now, updatedAt = :now, deliveryId = :did REMOVE GSI2PK, GSI2SK',
      ConditionExpression:'#s = :pending' }                                  -> reason[0] => AlreadySettled
[1] Put    { Item: deliveryItem(...), ConditionExpression:'attribute_not_exists(PK)' }
```
Stock is untouched (the reservation becomes a sale).
3. Failed: DECLINED, ERROR or VOIDED (index 0 = tx, index 1 = stock):
```
[0] Update { Key:{TX...}, UpdateExpression:'SET #s = :final, failureReason = :r, providerTransactionId = :pid, finalizedAt = :now, updatedAt = :now REMOVE GSI2PK, GSI2SK',
      ConditionExpression:'#s = :pending' }                                  -> reason[0] => AlreadySettled
[1] Update { Key:{CATALOG, PRODUCT#<pid>}, UpdateExpression:'SET stock = stock + :q, updatedAt = :now',
      ConditionExpression:'attribute_exists(PK)' }
```

Idempotency of outcome: the guard is the single condition `status = PENDING` on the transaction item, in the same atomic transaction as the side effects. Therefore, when GET-poll, webhook and sweep race, exactly one wins and applies stock/delivery effects once. The loser gets `TransactionCanceledException` with `ConditionalCheckFailed` at index 0, the adapter returns `AlreadySettled`, and `ApplyPaymentOutcome` reloads the transaction (consistent read) and returns it (same final status = success; a different final status = logged `OutcomeConflict`, returned as the stored truth, never a second write). The delivery's deterministic id and `attribute_not_exists` is a second safety net. Do not rely on the optional `ClientRequestToken` (it only deduplicates within 10 minutes and adds nothing here).

### Expiry of stale PENDING reservations (simplest robust approach)

DynamoDB TTL is not the answer: it deletes items lazily (up to ~48 h) and cannot release stock. Recommended: a scheduled sweep.
- EventBridge `rate(5 minutes)` triggers a Lambda (same bundle, `sweep.handler.ts`, `createApplicationContext`, so no HTTP) running `ExpirePendingTransactions`.
- It queries sparse GSI2 for PENDING with `createdAt < now - 15 min` (limit ~25 per run), and for each: ask the provider (`getTransactionByReference` / by id). If the provider reports a final status, call `ApplyPaymentOutcome` with it. If the provider knows nothing, or still reports PENDING after the cutoff, apply `ERROR` with reason `EXPIRED` (stock released through the same `settleFailed`).
- Always syncing with the provider before releasing prevents releasing stock for a payment that actually succeeded. A late APPROVED webhook after an expiry hits the `status = PENDING` condition and becomes a logged `OutcomeConflict` to reconcile manually (accepted edge case, documented).
- It also covers the crash window between "PENDING stored" and "provider call", and the case where the user closes the tab (the front stops polling).
- Cost is negligible (288 invocations/day, free tier).

---

## 5. Payment sequence (browser <-> API <-> provider)

```
Browser                              API (Lambda)                        Provider
  | GET /api/products ------------------>| consistent Query                    |
  |<-- 200 products (stock) -------------|                                     |
  | select qty, open modal, fill card+delivery                                  |
  | (card values live ONLY in the form component state, never in Redux/logs)    |
  | tokenize(number,cvc,exp,holder) ---- public key, direct to provider ------->|
  |<-- token id + brand + last4 ------------------------------------------------|
  | clear card inputs; store {token, brand, last4} in Redux                     |
  | POST /api/customers {email,name,...} >| upsert by email                     |
  |<-- 201/200 {id} ----------------------|                                     |
  | show backdrop summary (client calc is display-only)                         |
  | POST /api/transactions                | 1 validate (Zod) + VOs              |
  |   Idempotency-Key: <uuid>             | 2 recompute total server-side       |
  |   {productId, qty, customerId,        | 3 TransactWrite: stock-=qty + PUT   |
  |    cardToken, brand, last4,           |   tx(PENDING)  [reservation]        |
  |    delivery, acceptTerms:true}        | 4 adapter: GET merchant (public key)|--->| acceptance tokens
  |                                       |    <---------------------------------|<---|
  |                                       | 5 signature = sha256(reference +    |
  |                                       |   amount_in_cents + currency +      |
  |                                       |   integritySecret)   (hex)          |
  |                                       | 6 POST transactions (private key)   |--->| reference, amount_in_cents,
  |                                       |   {acceptance tokens, amount, cur,  |    | currency, signature,
  |                                       |    signature, customer_email,       |    | customer_email, payment_method
  |                                       |    reference, payment_method:CARD   |    | {type:CARD, token, installments}
  |                                       |    token, installments:1}           |<---| id + status PENDING
  |                                       | 7 store providerTransactionId       |
  |<-- 201 {id, status:PENDING} ----------|                                     |
  | navigate /transactions/:id, start polling                                   |
  | GET /api/transactions/:id (every ~2 s, max ~2 min)                          |
  |                                       | PENDING? -> provider GET tx --------|--->|
  |                                       | final -> ApplyPaymentOutcome (atomic, idempotent)
  |<-- 200 {status...} -------------------|                                     |
  |                                    (in parallel, if the webhook URL is registered:)
  |                                       |<--- POST /api/webhooks/payment-events (transaction.updated, signature{properties, checksum, timestamp})
  |                                       | verify: sha256(concat(values of listed properties, in order) + timestamp + eventsSecret) == checksum
  |                                       |   (timing-safe compare; optionally also the checksum header)
  |                                       | amount/currency match stored tx -> ApplyPaymentOutcome (same use case)
  |                                       |--- 200 ack ------------------------>|
  | final status shown; "Back to products" -> reset checkout slice, refetch GET /api/products (stock updated)
```

Notes:
- Acceptance tokens are fetched by the API (locked decision) but the user must still consent: the modal has a required checkbox with the provider's terms / personal-data links (links can be fetched through the front tokenizer port using the public key, display only) and sends `acceptTerms: true`. The API refuses without it. Acceptance tokens are short-lived, so fetch them per transaction, never cache them.
- The provider transaction is created synchronously in `POST /transactions` (sub-second; use `AbortSignal.timeout(~8s)`, Lambda timeout ~25 s, below the 29 s gateway cutoff). If the provider call fails, the use case compensates (`ERROR` + stock release) and returns 502, so the user can retry with a NEW idempotency key.
- Webhook endpoint is public (no auth other than checksum), behind the same throttling. Respond 200 for valid-but-unknown/already-applied events so the provider does not retry forever; 401 on bad checksum.
- Webhook registration (the "events URL") is, to my knowledge, configured in the provider's merchant dashboard. The project forbids dashboard login on the shared sandbox account, so the webhook may be impossible to register for real. Design consequence: polling is the guaranteed path and the webhook is implemented and fully tested with signed fixtures. Treat "webhook works live" as a nice-to-have, not as a dependency. Flag in the roadmap.

**Verify in phase (provider adapter, MEDIUM confidence items):** exact field names (`acceptance_token`, `accept_personal_auth`, top-level `signature`, `payment_method`), the token endpoint response (`brand`, `last_four`), the webhook checksum recipe and header name, whether the sandbox returns PENDING first then flips, and rate limits. Do this with a throwaway probe script using env vars, before writing the adapter.

---

## 6. Frontend architecture

### Feature-folder structure

```
apps/web/src/
├── app/                         # store.ts, rootReducer, router.tsx, providers, config loader (/config.json), persistence.ts
├── shared/
│   ├── ports/                   # ApiClient.ts, CardTokenizer.ts (interfaces)
│   ├── adapters/                # HttpApiClient.ts (fetch + contracts Zod parse), HttpCardTokenizer.ts
│   ├── ui/                      # Button, Modal, Backdrop, Spinner, Money formatter
│   └── styles/                  # tokens.css (custom properties), base.css, utilities
├── features/
│   ├── catalog/                 # catalogSlice, thunks, selectors, ProductListPage, ProductDetailPage, QuantityPicker
│   ├── checkout/                # checkoutSlice, CardForm, DeliveryForm, card-validation (Luhn, expiry, brand), SummaryBackdrop, guards
│   └── transaction/             # transactionSlice, polling listener, TransactionStatusPage
└── test/                        # fakes for ports, store factory, render helpers
```

### Slices

| Slice | State (persisted fields marked P) | Key actions/thunks |
|-------|-----------------------------------|--------------------|
| `catalog` | products, status; `selectedProductId` (P), `quantity` (P) | `fetchProducts`, `fetchProduct`, `setQuantity` |
| `checkout` | `step` ('idle' / 'card' / 'summary' / 'submitting') (P), `card {token, brand, last4}` (P), `delivery` form values (P), `customerId` (P), `idempotencyKey` (P), `acceptTerms` (P), error | `tokenizeCard`, `saveCustomer`, `submitPayment`, `resetCheckout` |
| `transaction` | `id` (P), `status` (P), `detail`, `polling: idle/active/timeout`, error | `startPolling`, `stopPolling`, `transactionUpdated`, `fetchTransaction` |

Never in Redux: PAN, CVC, expiry, holder (component-local state, discarded after tokenization). Never persisted: product list, loading/error flags.

### Thunks vs RTK Query

Use `createAsyncThunk` with injected ports through `thunk.extraArgument` (`{ api, tokenizer, clock }`). Do NOT add RTK Query: the data set is tiny, the interesting flows (tokenize -> customer -> transaction -> polling) are sequential effects rather than cache problems, the project asks for "slices por dominio, thunks para efectos", and thunks with injected ports are easier to unit-test with fakes. (RTK Query would be defensible for `GET /products`, but two data-fetching idioms in a small app costs clarity.)

### Polling with listener middleware

`createListenerMiddleware` with an effect on `startPolling`: `listenerApi.cancelActiveListeners()` first, then loop `fetchTransaction(id)` -> `await listenerApi.delay(2000)` (gentle backoff to ~3 s), stop when status is not PENDING or after ~2 min (state `timeout`, UI offers "check again"), and exit cleanly when `stopPolling` is dispatched or the `listenerApi.signal` aborts (unmount/leave). Transient network errors retry; they do not end the loop. The fake `Clock`/`delay` is injected for tests (Jest fake timers).

### Routing (react-router, `createBrowserRouter`) and guards, 5 screens

| Route | Screen(s) | Guard |
|-------|-----------|-------|
| `/` | 1. Product list (cards, stock) | none |
| `/products/:id` | 1b. Product detail + quantity + "Pay with credit card" | product exists (loader/404) |
| `/products/:id/checkout` | 2. Modal: card + delivery data | requires `quantity >= 1`; else redirect to `/products/:id` |
| `/products/:id/checkout/summary` | 3. Backdrop summary + Pay | requires `checkout.card.token` and `delivery` and `customerId`; else redirect to `/products/:id/checkout` |
| `/transactions/:id` | 4. Final status (polls while PENDING) | none: it rehydrates from the API by id; a refresh or a shared link works even with empty state |
| back to `/products/:id` | 5. Product with refreshed stock | triggers `resetCheckout` + `fetchProducts` |

Persisted `checkout.step` drives a top-level `ResumeRedirect` on boot: if `transaction.id` exists and is PENDING or just finished, send to `/transactions/:id`; else if the step is `card/summary`, go to the matching route. Refresh with PENDING: the transaction page mounts, dispatches `fetchTransaction` + `startPolling`, and converges to the final status.

### Persistence whitelist

Prefer a small hand-written persistence (`loadState`/`saveState` with a throttled `store.subscribe`) over `redux-persist` (unmaintained for years, too heavy for this). Storage: `sessionStorage` (survives refresh, dies with the tab, less PII lingering). Persist only the fields marked P above, in a versioned envelope `{ v: 1, data }`; on load parse with a Zod schema and discard on mismatch (protects against stale shape after deploys). Add a test asserting that a state containing card fields never serializes them.

### Ports/adapters on the front

- `ApiClient` (interface: `listProducts`, `getProduct`, `upsertCustomer`, `createTransaction(idempotencyKey, body)`, `getTransaction`) implemented by `HttpApiClient` (fetch, base URL `/api` from runtime config, response parsed with the contracts' Zod schemas, errors normalized to the uniform error shape).
- `CardTokenizer` (interface: `tokenize(card): Promise<{token, brand, last4}>`, `getTermsLinks()`) implemented by `HttpCardTokenizer`, which calls the provider with the public key from runtime config. Tests inject fakes, so no network and no provider specifics leak into slices or components.
- Runtime config: `GET /config.json` fetched before rendering (`{ apiBaseUrl, providerPublicKey, providerBaseUrl }`), generated at deploy time by CDK (see section 7). No env baked into the bundle, so one build serves every environment and CDK has no circular dependency.

---

## 7. Infra topology (CDK, `infra/`)

Three stacks, wired in order: `DataStack` -> `ApiStack` -> `WebStack`.

| Stack | Resources |
|-------|-----------|
| `DataStack` | DynamoDB table (PAY_PER_REQUEST, GSI1, GSI2; `RemovalPolicy.DESTROY` is acceptable for a challenge, document it) |
| `ApiStack` | API Lambda (`NodejsFunction`, esbuild bundle, Node 22, 512 MB, timeout ~25 s), REST API with `{proxy+}` integration, stage throttling (rate/burst) and a gateway response for 429 with the uniform body, sweep Lambda + EventBridge rule `rate(5 minutes)`, IAM grants (table CRUD, SSM read) |
| `WebStack` | Private S3 bucket + CloudFront (OAC via `S3BucketOrigin.withOriginAccessControl`), `/api/*` behavior to API Gateway, response headers policy, `BucketDeployment` of the web build plus `config.json` |

**How the SPA learns the API URL, and CORS without circular dependencies:** CloudFront serves both origins on one hostname: default behavior -> S3, `/api/*` -> the API Gateway origin (`HttpOrigin(<apiId>.execute-api.<region>.amazonaws.com, originPath:'/<stage>')`, `CachePolicy.CACHING_DISABLED`, `AllViewerExceptHostHeaderPolicy`, allowed methods ALL). Nest uses `setGlobalPrefix('api')`. Consequences:
- The SPA calls a relative `/api/...`: same-origin, so CORS is not needed in production (the API's CORS config is default-deny; allow `http://localhost:<port>` only via an env var for local dev). This satisfies "CORS restringido" and removes the Lambda<->CloudFront circular reference (the API would otherwise need the CloudFront domain for CORS, and the CloudFront CSP would need the API domain).
- CSP `connect-src` is `'self'` plus the provider's API origin (injected from env at deploy, not committed). `script-src 'self'`, `frame-ancestors 'none'`, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` in one `ResponseHeadersPolicy`.
- `config.json` is written at deploy with `Source.jsonData('config.json', {...})` (apiBaseUrl `/api`, public key and provider base URL read from deploy-time env/SSM, never committed), served `no-cache`.
- The webhook URL is the same-origin `/api/webhooks/payment-events`. Swagger lives at `/api/docs`; it needs relaxed CSP (Swagger UI inline assets), so give `/api/docs*` its own behavior with a separate, relaxed headers policy, or serve a static Redoc/OpenAPI JSON page. Handle this explicitly or the strict CSP breaks the docs page.
- CloudFront invalidation on web deploy (`BucketDeployment` `distribution` + `distributionPaths`), SPA fallback via custom error response 403/404 -> `/index.html` (200) for the default behavior only. Careful that it does not rewrite API 404s: scope the fallback with a CloudFront Function on viewer-request for non-`/api` paths instead of distribution-wide error responses.

**Secrets:** use SSM Parameter Store `SecureString` (standard tier is free) rather than Secrets Manager (about $0.40/secret/month, outside free tier). CloudFormation cannot create SecureString, so create the 3 parameters out of band (documented CLI script; the values come from the local `.env`) and have CDK only reference them (`fromSecureStringParameterAttributes`) and `grantRead` to the Lambdas. The Lambda reads them once per cold start (`GetParameters` with decryption, module-level cache). Env vars hold only parameter NAMES and non-secret config (fees, max quantity, table name, CORS origin). Keys: private key, integrity secret, events secret. The public key is non-secret but still comes from deploy-time config.

---

## 8. Architectural Patterns (summary)

| Pattern | Where | Why |
|---------|-------|-----|
| Hexagonal (ports and adapters) | back modules | rubric bonus, testable use cases with in-memory fakes |
| ROP (`Result`/`AsyncResult`) | use cases | rubric bonus, explicit error unions, one HTTP mapping |
| Single convergence use case | `ApplyPaymentOutcome` | polling, webhook and sweep share one idempotent write |
| Reservation + compensation | stock at PENDING | no overselling; failure/expiry releases |
| Conditional writes as the concurrency control | DynamoDB | no locks, no read-modify-write |
| Intent-revealing atomic ports | `TransactionLedger` | avoids a fake generic UnitOfWork |
| Ports and adapters on the front | `ApiClient`, `CardTokenizer` | testable thunks, hides provider |
| Runtime config over build-time env | `/config.json` | one build, no CDK cycles |

## Anti-Patterns

- **Trusting the client amount.** Always recompute from the product price and server fees; ignore any amount in the request.
- **Decrementing stock after the provider call.** Reserve first, atomically, then call the provider; compensate on failure.
- **Letting a Lambda wait for the final status.** The gateway cuts at 29 s; the front polls.
- **Applying outcomes in several code paths.** One `ApplyPaymentOutcome`; the webhook and polling must not write differently.
- **Read-then-write stock** (`get` then `put`). Use the conditional `stock >= :q` update.
- **GSI for something that needs read-your-writes** (stock list). Use base-table consistent reads.
- **Nest decorators inside domain/application**, or `throw` for expected failures (breaks the ROP and hexagonal rubric items).
- **Generic UnitOfWork over DynamoDB.** Leaky; use the specific ledger methods.
- **Persisting form state wholesale.** Whitelist; never card number or CVC; never log request bodies of card routes.
- **Mapping errors to HTTP in controllers.** One map, one filter.
- **Relying on DynamoDB TTL to release reservations.**

## Scaling Considerations

| Scale | Adjustment |
|-------|------------|
| Challenge scale (tens of users) | As designed. On-demand DynamoDB, Lambda default concurrency. |
| First bottleneck | Hot product item (one `CATALOG` item per product under contention): conditional update serializes writes (about 1000 WCU/partition), fine for this domain; shard stock counters only if flash sales appear. |
| Second | Provider rate limits during polling: add server-side short-circuit (do not call the provider if the last sync was under 1 s ago) and client backoff. |

## Integration Points

| Service | Pattern | Notes |
|---------|---------|-------|
| Payment provider (public key) | browser -> provider (tokenize, merchant/terms) | CSP must allow its origin; keys from runtime config |
| Payment provider (private key) | API -> provider (create/get tx), `fetch` with timeout, typed errors, no retries on create (idempotent by reference only if provider guarantees it; verify) | never log tokens or bodies |
| Provider webhook | provider -> API, checksum verified | may not be registrable on the shared account |
| SSM Parameter Store | cold-start read, cached | 3 secrets |
| EventBridge | schedule -> sweep Lambda | 5 min |

| Internal boundary | Communication | Notes |
|-------------------|---------------|-------|
| transactions -> products/customers/deliveries | via ports (application) | lint-enforced |
| web -> api | contracts (Zod) | single source of truth for shapes and status enum |
| web slices -> network | thunk extraArgument ports | no direct `fetch` in slices/components |

## 9. Suggested Build Order (dependencies)

```
0 Foundations: contracts (schemas, status enum, error body), shared kernel (Result, AsyncResult, Money, Email), CI with coverage thresholds
   |
1 Domain + application with in-memory fakes (products/customers/transactions/deliveries, state machine, pricing, ApplyPaymentOutcome, CreateTransaction)   <- unlocks heavy unit coverage early
   |
2 DynamoDB adapters + key helpers + seed script (TransactWrite conditions, reason mapping), tested with SDK mocks and/or DynamoDB Local
   |
3 Nest wiring: modules (factories), controllers, Zod pipe, DomainErrorFilter, Swagger, Helmet, Lambda handler  --> products/customers/deliveries endpoints live locally
   |                                           \
4a Provider probe + HttpPaymentProviderAdapter  \   (probe BEFORE adapter; needs sandbox keys in .env)
   + webhook verifier + GET sync + sweep         \
   |                                              \
5 CDK DataStack + ApiStack: first real deploy of the API (early, proves Lambda bundle and cold start)
   |                                              
6 Web: shell, tokens.css, router, ports + fakes, catalog feature (can start after contracts + step 3 using a fake ApiClient, in parallel with 4/5)
   |
7 Web: checkout (card validation, tokenizer adapter, delivery form, backdrop summary), submitPayment
   |
8 Web: transaction page, polling listener, persistence + resume guards (needs 4a for a real end-to-end)
   |
9 CDK WebStack: S3 + CloudFront + /api behavior + headers policy + config.json; end-to-end smoke on the deployed URL; Observatory check
   |
10 Hardening: rate limiting verification, README (data model, diagrams, coverage tables), responsive/cross-browser pass, optional E2E
```

Roadmap implications: (a) coverage thresholds from phase 0; (b) deploy the API early (5) to avoid a last-minute Lambda/Nest surprise; (c) the front can proceed in parallel against fakes once contracts exist; (d) the provider adapter is the main external risk, so schedule the probe before design details harden; (e) the webhook and sweep are separate small phases after the polling path works end to end.

## Open Questions / Flags for deeper research

- Provider wire details and webhook registration feasibility (see section 5).
- Zod to OpenAPI bridge compatible with the installed Zod major, and Swagger UI under strict CSP.
- Nest on Lambda adapter choice and cold-start tuning (`@codegenie/serverless-express` is the maintained fork of the older adapter; confirm current at install time).
- Workspace consumption of `packages/contracts` by Jest (CJS) and Vite (ESM): decide dual build vs path mapping in phase 0.
- Whether SSM SecureString reads at cold start add noticeable latency (expected small; measure).

## Sources

- Project context: `.planning/PROJECT.md` (locked decisions).
- DynamoDB `TransactWriteItems`, condition expressions and cancellation reasons: AWS DynamoDB Developer Guide (training knowledge, HIGH for semantics).
- CloudFront OAC and CDK `S3BucketOrigin`, `ResponseHeadersPolicy`, `HttpOrigin`: AWS CDK API reference (training knowledge, MEDIUM; confirm the API names for the installed `aws-cdk-lib`).
- Provider API behavior: the provider's public documentation, from training knowledge only (MEDIUM/LOW until probed).
- Redux Toolkit listener middleware and `createAsyncThunk` extra argument: Redux Toolkit docs (training knowledge, HIGH).

---
*Architecture research for: card-payment checkout SPA + hexagonal serverless API*
*Researched: 2026-12-15*
