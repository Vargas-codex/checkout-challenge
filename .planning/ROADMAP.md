# Roadmap: Checkout Challenge

## Overview

SPA mobile-first de checkout con tarjeta contra una pasarela de pagos sandbox, con una API NestJS hexagonal en Lambda y DynamoDB, desplegada con CDK. El camino: primero cimientos estrictos (CI con cobertura, contratos, kernel `Result`), luego el núcleo de la API con fakes y DynamoDB, el primer deploy de la API para eliminar el riesgo de empaquetado, la integración con la pasarela, el front en dos tramos (catálogo/checkout y transacción/recuperación), el deploy del front con seguridad y, al final, pulido con evidencia (README, cross-browser). Cada fase agrupa varias features; cada feature (un plan) es una rama `feat/<feature>` con su PR a `main` y commits convencionales, como recomienda la spec.

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3): trabajo planificado del milestone
- Decimal phases (2.1, 2.2): inserciones urgentes (vía `/gsd:phase insert`)

- [x] **Phase 1: Fundaciones, CI y contratos** - Node 24, CI con umbral 80%, Jest, contratos Zod, kernel Result, guards de marca/secretos (completed 2026-12-16)
- [ ] **Phase 2: Núcleo de la API y adaptadores DynamoDB** - Dominio hexagonal con ROP, desenlace idempotente, stock atómico y seed
- [ ] **Phase 3: Capa HTTP, Swagger y primer deploy de la API** - Endpoints de lectura/clientes, errores uniformes, Swagger y API desplegada en AWS
- [ ] **Phase 4: Pasarela de pagos, webhook y ruta de sondeo en servidor** - Sonda sandbox, adaptador, POST/GET transacciones, idempotencia y webhook firmado
- [ ] **Phase 5: Catálogo web y entrada al checkout** - Catálogo, imágenes rápidas, modal de tarjeta y entrega, tokenización y resumen backdrop
- [ ] **Phase 6: Pantalla de transacción, sondeo y recuperación al refrescar** - Procesamiento, estados finales, persistencia y reanudación tras refresco
- [ ] **Phase 7: Deploy web, borde same-origin y endurecimiento de seguridad** - S3 + CloudFront, headers, throttling, barrido de reservas y Observatory
- [ ] **Phase 8: Pulido, cross-browser y README** - README con evidencia, verificación en 3 motores, smoke E2E e historial limpio

## Phase Details

### Phase 1: Fundaciones, CI y contratos

**Goal**: El repo tiene una base estricta e inamovible: CI que falla si la cobertura baja de 80%, contratos compartidos y guards de reglas duras, antes de escribir lógica de negocio.
**Depends on**: Nothing (first phase)
**Requirements**: FND-01, FND-02, FND-03, FND-04, FND-05, FND-06, FND-07
**Success Criteria** (what must be TRUE):

  1. Un PR abierto dispara GitHub Actions con lint, typecheck, test con cobertura y build sobre Node 24, y el pipeline queda en rojo si statements, branches, functions o lines bajan de 80% en `apps/web` o `apps/api`
  2. `apps/web` (jsdom) y `apps/api` (node) ejecutan cada uno al menos un test real con Jest + `@swc/jest` y consumen esquemas de `packages/contracts`
  3. `Result`/`AsyncResult` (map, flatMap, match) y los value objects `Money`, `Email` y `Quantity` existen con tests, y ESLint falla si `domain` importa Nest, AWS, Zod o `contracts`, o si `application` importa `infrastructure`
  4. Un commit, nombre de rama o mensaje con el nombre de marca, o un secreto en el árbol, el `git log` o `dist/`, es rechazado localmente (hooks) y en CI

**Plans**: 5 plans (una rama `feat/<feature>` + PR por plan, secuenciales)

Plans:
**Wave 1**

- [x] 01-01-PLAN.md — toolchain Node 24, checker de umbrales de cobertura y CI `quality` (feat/toolchain-ci)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 01-02-PLAN.md — guard de términos y secretos: hooks, job `guard`, escaneo de dist y protección de rama (feat/guards)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 01-03-PLAN.md — scaffold Nest 12 + Jest, kernel Result/AsyncResult, Money/Email/Quantity y reglas de capas (feat/api-scaffold)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 01-04-PLAN.md — scaffold React + Vite + Redux + Jest jsdom y escaneo del bundle web (feat/web-scaffold)

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 01-05-PLAN.md — packages/contracts con Zod consumido por web y api (feat/contracts)

### Phase 2: Núcleo de la API y adaptadores DynamoDB

**Goal**: La lógica de negocio del back está completa y probada sin HTTP: reservas de stock atómicas, desenlace de pago idempotente y datos sembrados, todo con arquitectura hexagonal y ROP.
**Depends on**: Phase 1
**Requirements**: API-07, TXN-05, TXN-08, CAT-06
**Success Criteria** (what must be TRUE):

  1. Los casos de uso (crear transacción, aplicar desenlace, consultar, expirar) encadenan `Result` sin excepciones para control de flujo y dependen solo de puertos; el dominio no importa Nest, AWS ni Zod
  2. `ApplyPaymentOutcome` aplicado dos veces, o desde dos orígenes a la vez, produce un único desenlace: APPROVED crea la delivery y confirma la reserva; DECLINED/ERROR/VOIDED liberan el stock; todo atómico y protegido por `status = PENDING`
  3. Un test de integración contra DynamoDB Local lanzando compras concurrentes sobre poco stock nunca deja el stock negativo ni vende más unidades de las existentes
  4. Un script reproducible siembra de 3 a 5 productos en DynamoDB y se puede ejecutar varias veces sin duplicar
  5. La cobertura de `apps/api` se mantiene sobre 80% con el umbral del CI activo

**Plans**: TBD

### Phase 3: Capa HTTP, Swagger y primer deploy de la API

**Goal**: La API responde por HTTP con errores uniformes y Swagger público, y está desplegada en AWS desde ya para descubrir temprano los problemas de empaquetado en Lambda.
**Depends on**: Phase 2
**Requirements**: API-01, API-02, API-03, API-04, API-05, API-06, INF-01, INF-02, SEC-03, SEC-05
**Success Criteria** (what must be TRUE):

  1. `GET /api/products` y `GET /api/products/:id` en la URL pública desplegada devuelven los productos sembrados con su stock, y `/api/docs` muestra Swagger generado desde los esquemas Zod
  2. `POST /customers` hace upsert por email (mismo email, mismo cliente) y `GET /customers/:id` y `GET /deliveries/:id` devuelven datos o 404
  3. Toda falla devuelve el sobre de error uniforme con el código correcto (400/404/409/422/429), toda respuesta lleva `X-Request-Id`, y ningún log contiene datos de tarjeta ni tokens
  4. La tabla DynamoDB y la Lambda detrás de API Gateway se crean con CDK; las llaves privada, de integridad y de eventos se cargan en SSM SecureString con un script documentado y no aparecen en el repo ni en la plantilla sintetizada
  5. La API usa Helmet y CORS deniega por defecto, permitiendo solo el origen local de desarrollo configurado por variable de entorno
  6. La Lambda de la API se define en CDK con `Runtime.NODEJS_24_X` (mismo Node 24 que `.nvmrc`, `engines` y CI); esto cierra la parte "runtime de Lambda alineado" de FND-01, diferida explícitamente desde la Phase 1

**Plans**: TBD

### Phase 4: Pasarela de pagos, webhook y ruta de sondeo en servidor

**Goal**: Una compra real contra el sandbox funciona desde la API: se crea la transacción, se cobra, el estado final se refleja y el stock queda consistente por sondeo, webhook o conciliación.
**Depends on**: Phase 3
**Requirements**: TXN-01, TXN-02, TXN-03, TXN-04, TXN-06
**Success Criteria** (what must be TRUE):

  1. `POST /api/transactions` con un token de tarjeta del sandbox recalcula el total en el servidor, reserva el stock y responde 201 con la transacción PENDING y su referencia única; si la pasarela falla, el stock se libera y la API responde 502
  2. Repetir `POST /transactions` con el mismo `Idempotency-Key` y payload devuelve la transacción original, y con payload distinto devuelve 409
  3. `GET /api/transactions/:id` consulta a la pasarela mientras esté PENDING y, al llegar a APPROVED, DECLINED, ERROR o VOIDED, el estado y el stock quedan actualizados; con las dos tarjetas públicas del sandbox se observan los desenlaces aprobado y declinado
  4. `POST /api/webhooks/payment-events` responde 200 a eventos válidos, duplicados o de referencia desconocida y 401 a un checksum manipulado, comprobado con fixtures firmados
  5. Una sonda documentada (sin llaves ni URLs en el repo) confirma el contrato real de la pasarela antes de fijar el adaptador, y la API redesplegada responde en AWS

**Plans**: TBD

### Phase 5: Catálogo web y entrada al checkout

**Goal**: El cliente puede explorar el catálogo, elegir cantidad, ingresar tarjeta y entrega en un modal validado, tokenizar la tarjeta en el navegador y ver el resumen listo para pagar.
**Depends on**: Phase 1, Phase 3 (puede avanzar en paralelo con la Phase 4 usando fakes del cliente de API)
**Requirements**: CAT-01, CAT-02, CAT-03, CAT-04, CAT-05, CHK-01, CHK-02, CHK-03, CHK-04, CHK-05, CHK-06, CHK-07, CHK-08, CHK-09, CHK-10, PAY-01, PAY-02, PAY-03, RES-07
**Success Criteria** (what must be TRUE):

  1. El cliente ve la lista de productos con imagen, precio en COP y stock, abre un detalle y elige una cantidad limitada por stock y máximo por pedido; un producto agotado no permite comprar
  2. Las imágenes cargan en AVIF/WebP con `srcset` y tamaños fijos, hay skeletons sin saltos de layout, y nada se desborda en 375×667 ni en 320 de ancho
  3. "Pay with credit card" abre un `<dialog>` nativo donde el número se valida con Luhn y se formatea sin saltos de cursor, se muestra el logo VISA/MasterCard, y fecha, CVC, titular, datos de entrega (departamento y ciudad dependientes), documento, cuotas y checkboxes de términos se validan con errores anunciados y foco al primer error
  4. La tarjeta se tokeniza desde el navegador con la llave pública y el PAN, el CVC y la fecha no salen del estado del componente
  5. El resumen aparece en un backdrop de dos capas con producto × cantidad, tarifas y total calculados por el servidor, y el botón Pagar se deshabilita mientras la petición está en curso

**Plans**: TBD
**UI hint**: yes

### Phase 6: Pantalla de transacción, sondeo y recuperación al refrescar

**Goal**: El flujo de 5 pantallas se completa de punta a punta: el cliente ve el resultado real del pago, vuelve al producto con el stock actualizado y sobrevive a un refresco de página.
**Depends on**: Phase 4, Phase 5
**Requirements**: RES-01, RES-02, RES-03, RES-04, RES-05, RES-06
**Success Criteria** (what must be TRUE):

  1. Tras pagar, el cliente ve una pantalla de procesamiento mientras la transacción está PENDING; el sondeo con backoff termina en el estado final o, al vencer ~2 min, muestra "consultar de nuevo"
  2. El cliente ve el estado final (APPROVED/DECLINED/ERROR/VOIDED) con el detalle de la transacción, las cuotas y, si fue aprobada, la delivery con su referencia
  3. "Try another card" reabre el modal con los datos de entrega precargados, y "Volver a productos" reinicia el checkout y muestra el stock actualizado
  4. Refrescar la página con una transacción PENDING reanuda el sondeo hasta el estado final; si el token de tarjeta venció, el cliente vuelve al formulario de tarjeta
  5. Lo persistido en `localStorage` es un sobre versionado y validado que nunca contiene PAN, CVC ni fecha, comprobado por un test

**Plans**: TBD
**UI hint**: yes

### Phase 7: Deploy web, borde same-origin y endurecimiento de seguridad

**Goal**: App y API quedan desplegadas y conectadas bajo un mismo origen HTTPS con cabeceras de seguridad estrictas, throttling y limpieza automática de reservas vencidas.
**Depends on**: Phase 3, Phase 6
**Requirements**: INF-03, INF-04, SEC-01, SEC-02, SEC-04, SEC-06, TXN-07
**Success Criteria** (what must be TRUE):

  1. Desde un checkout limpio, un solo comando despliega todo y la URL pública de CloudFront sirve la SPA por HTTPS, con `/api/*` llegando a la API y un refresco sobre cualquier ruta devolviendo la app
  2. Una compra completa con tarjeta de sandbox funciona en la URL desplegada con la CSP estricta activa (`connect-src` limitado a la API propia y a la pasarela), y `/api/docs` sigue funcionando con su política relajada
  3. Las respuestas incluyen HSTS, nosniff, `frame-ancestors 'none'`, Referrer-Policy y Permissions-Policy, y Mozilla Observatory da A o mejor sobre la URL de CloudFront, con el resultado registrado
  4. El throttling deja margen para el sondeo, es más estricto en `POST /transactions` y responde 429 con el sobre uniforme
  5. Una Lambda programada cada 5 minutos consulta a la pasarela y libera las reservas PENDING vencidas sin soltar pagos realmente aprobados

**Plans**: TBD
**UI hint**: yes

### Phase 8: Pulido, cross-browser y README

**Goal**: Quien evalúa puede entender, ejecutar y verificar la solución con evidencia: README completo, UI probada en tres motores e historial de git limpio.
**Depends on**: Phase 7
**Requirements**: DOC-01, DOC-02, DOC-03, DOC-04, DOC-05
**Success Criteria** (what must be TRUE):

  1. El README cubre arquitectura, modelo de datos DynamoDB (llaves, GSIs, patrones de acceso), link a Swagger, tablas de cobertura front/back del CI real, links del deploy, instrucciones locales con solo nombres de variables y tarjetas públicas de prueba con su resultado esperado
  2. El README documenta cifras de Lighthouse en mobile, el resultado de Observatory y el diseño de expiración de reservas y del webhook
  3. La UI se verifica sin desbordes en 375×667 y 320 en Chromium, Firefox y WebKit
  4. Un smoke E2E con Playwright en los tres motores recorre el camino feliz y el refresco en PENDING con la pasarela simulada a nivel de red
  5. El repo es público, con rama y PR por feature, commits convencionales y sin rastro del nombre de marca ni de secretos en todo el `git log`

**Plans**: TBD
**UI hint**: yes

## Progress

**Execution Order:**
Las fases se ejecutan en orden numérico: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8. La Phase 5 puede correr en paralelo con la Phase 4 (depende solo de 1 y 3).

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Fundaciones, CI y contratos | 5/5 | Complete   | 2026-12-16 |
| 2. Núcleo de la API y adaptadores DynamoDB | 0/TBD | Not started | - |
| 3. Capa HTTP, Swagger y primer deploy de la API | 0/TBD | Not started | - |
| 4. Pasarela de pagos, webhook y ruta de sondeo en servidor | 0/TBD | Not started | - |
| 5. Catálogo web y entrada al checkout | 0/TBD | Not started | - |
| 6. Pantalla de transacción, sondeo y recuperación al refrescar | 0/TBD | Not started | - |
| 7. Deploy web, borde same-origin y endurecimiento de seguridad | 0/TBD | Not started | - |
| 8. Pulido, cross-browser y README | 0/TBD | Not started | - |
