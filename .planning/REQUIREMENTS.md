# Requirements: Checkout Challenge

**Defined:** 2026-12-15
**Core Value:** El flujo de checkout de 5 pantallas funciona de punta a punta desplegado en AWS: cobra con la pasarela sandbox, refleja el estado final real, nunca sobrevende stock y sobrevive a un refresco de página, con cobertura >80% en front y back.

## v1 Requirements

Requisitos de la entrega. Cada uno se asigna a exactamente una fase del roadmap.

### Fundaciones y calidad (FND)

- [ ] **FND-01**: El repo usa Node 24 (`engines`, `.nvmrc`, CI y runtime de Lambda alineados)
- [x] **FND-02**: CI en GitHub Actions corre lint, typecheck, test con cobertura y build en cada PR, y falla si cualquier métrica (statements/branches/functions/lines) baja de 80% en `apps/web` o `apps/api`
- [x] **FND-03**: Jest (con `@swc/jest`) configurado en web (jsdom) y api (node), cada uno con al menos un test real pasando desde el primer PR
- [x] **FND-04**: `packages/contracts` expone esquemas Zod compartidos (requests, responses, enum de estados, códigos de error, sobre de error, esquema de entrega) consumidos por web y api
- [x] **FND-05**: Tipo `Result`/`AsyncResult` propio (ok/err, map, flatMap, match) y value objects `Money`, `Email`, `Quantity` con tests
- [x] **FND-06**: Reglas de ESLint que impiden que `domain` importe Nest, AWS, Zod o `contracts`, y que `application` importe `infrastructure`
- [x] **FND-07**: El guard de nombre de marca y secretos cubre pre-commit, commit-msg, nombres de rama y CI (árbol y `git log`), y CI busca patrones de secretos en `dist/`

### Catálogo (CAT)

- [ ] **CAT-01**: El cliente ve una lista de 3-5 productos sembrados con imagen, nombre, precio en COP y stock
- [ ] **CAT-02**: El cliente ve el detalle de un producto con descripción, precio, imagen y unidades disponibles
- [ ] **CAT-03**: El cliente elige una cantidad 1..N acotada por el stock y por un máximo por pedido; un producto agotado no se puede comprar
- [ ] **CAT-04**: Las imágenes se sirven en AVIF/WebP con `srcset`, `width`/`height` fijos y lazy loading (salvo la imagen principal), sin desbordes en 375×667 ni en 320 de ancho
- [ ] **CAT-05**: Hay estados de carga (skeletons sin CLS), vacío y error, y un 409 de stock se muestra con un mensaje claro
- [ ] **CAT-06**: Un script reproducible siembra los productos en DynamoDB

### Checkout: tarjeta y entrega (CHK)

- [ ] **CHK-01**: "Pay with credit card" abre un modal (`<dialog>` nativo, con scroll interno) con los datos de tarjeta y de entrega
- [ ] **CHK-02**: El número de tarjeta se valida con Luhn y se formatea sin mover el cursor (pegar y Backspace incluidos); se detecta VISA o MasterCard y se muestra su logo con nombre accesible
- [ ] **CHK-03**: La fecha de vencimiento debe ser futura, el CVC de 3-4 dígitos y el titular obligatorio; los campos usan `autocomplete`/`inputmode` correctos
- [ ] **CHK-04**: El cliente ingresa datos de entrega (nombre, email, celular `+57` de 10 dígitos, dirección, departamento y ciudad) validados con el esquema compartido
- [ ] **CHK-05**: Departamento y ciudad son selects dependientes alimentados por una lista DANE recortada
- [ ] **CHK-06**: El cliente indica tipo y número de documento, que se envían como datos del cliente a la pasarela
- [ ] **CHK-07**: El cliente elige el número de cuotas (1 por defecto), que se muestra en el resumen y en el resultado
- [ ] **CHK-08**: El cliente acepta los términos y la autorización de datos personales mediante checkboxes con enlace a sus permalinks
- [ ] **CHK-09**: La tarjeta se tokeniza desde el navegador con la llave pública; el PAN, el CVC y la fecha nunca salen del estado del componente
- [ ] **CHK-10**: Los errores se anuncian con `aria-live`, el foco va al primer error y vuelve al disparador al cerrar el modal

### Resumen y pago (PAY)

- [ ] **PAY-01**: El cliente ve un resumen en un backdrop de dos capas (patrón Material, CSS propio) con producto × cantidad, tarifa base, tarifa de envío y total calculados por el servidor
- [ ] **PAY-02**: El botón Pagar se deshabilita mientras la petición está en curso y no permite pagos duplicados
- [ ] **PAY-03**: El backdrop respeta `inert`, `aria-expanded`, `dvh`, safe-area y `prefers-reduced-motion`

### API de transacciones (TXN)

- [ ] **TXN-01**: `POST /transactions` valida la entrada, recalcula el total en el servidor, reserva stock de forma atómica (TransactWrite condicional) y crea la transacción PENDING con referencia única (201)
- [ ] **TXN-02**: Tras crear el PENDING, la API obtiene los tokens de aceptación, firma con SHA256 de integridad y crea la transacción en la pasarela; si la pasarela falla, el stock se libera (compensación)
- [ ] **TXN-03**: `POST /transactions` acepta un header `Idempotency-Key`: el mismo payload devuelve la transacción original y uno distinto devuelve 409
- [ ] **TXN-04**: `GET /transactions/:id` devuelve el estado; si sigue PENDING consulta la pasarela y concilia
- [ ] **TXN-05**: Un único caso de uso `ApplyPaymentOutcome` aplica el desenlace de forma idempotente: APPROVED crea la delivery y vuelve definitiva la reserva; DECLINED/ERROR/VOIDED liberan el stock; todo atómico y protegido por `status = PENDING`
- [ ] **TXN-06**: `POST /webhooks/payment-events` verifica el checksum con la llave de eventos (comparación de tiempo constante), responde 200 a duplicados y referencias desconocidas, 401 si hay manipulación, y aplica el mismo desenlace; queda probado con fixtures firmados (sin registrar en el dashboard)
- [ ] **TXN-07**: Una Lambda programada (EventBridge, cada 5 min) consulta la pasarela y libera las reservas PENDING vencidas
- [ ] **TXN-08**: Ninguna sobreventa bajo concurrencia, demostrado con un test de integración contra DynamoDB Local

### API general (API)

- [ ] **API-01**: `GET /products` y `GET /products/:id` devuelven productos con stock (lectura consistente)
- [ ] **API-02**: `POST /customers` hace upsert idempotente por email y `GET /customers/:id` devuelve el cliente
- [ ] **API-03**: `GET /deliveries/:id` devuelve los datos de entrega y su estado
- [ ] **API-04**: Los errores usan un sobre uniforme y los códigos correctos (200/201/400/401/404/409/422/429/502), mapeados en un solo lugar
- [ ] **API-05**: Swagger/OpenAPI público, generado a partir de los mismos esquemas Zod
- [ ] **API-06**: Cada respuesta, log y sobre de error lleva un `X-Request-Id` de correlación; nunca se registran datos de tarjeta ni tokens
- [ ] **API-07**: Arquitectura hexagonal (dominio puro, casos de uso con puertos, adaptadores) y casos de uso que encadenan `Result` sin excepciones para control de flujo

### Resultado y resiliencia (RES)

- [ ] **RES-01**: El cliente ve una pantalla de procesamiento mientras la transacción está PENDING; el front sondea con backoff (~2 s a ~5 s, tope ~2 min) y muestra "consultar de nuevo" al vencer el tiempo
- [ ] **RES-02**: El cliente ve el estado final (APPROVED/DECLINED/ERROR/VOIDED) con el detalle de la transacción y, si fue aprobada, la delivery creada con su referencia
- [ ] **RES-03**: "Try another card" reabre el modal con los datos de entrega precargados
- [ ] **RES-04**: "Volver a productos" reinicia el checkout y vuelve a pedir el stock actualizado
- [ ] **RES-05**: El estado de Redux se persiste en `localStorage` (como indica la spec) con una allowlist en un sobre versionado con expiración y validado con Zod; nunca contiene PAN, CVC ni fecha (lo comprueba un test)
- [ ] **RES-06**: Al refrescar con una transacción PENDING se reanuda el sondeo hasta el estado final; si el token de tarjeta persistido venció o falta, el cliente vuelve al formulario de tarjeta
- [ ] **RES-07**: El front usa Redux Toolkit con slices por dominio, thunks con puertos inyectados y selectores; sin router (el paso persistido controla las pantallas)

### Seguridad (SEC)

- [ ] **SEC-01**: Todo se sirve por HTTPS (CloudFront y API Gateway)
- [ ] **SEC-02**: La response headers policy de CloudFront aplica CSP estricta (`connect-src` limitado a la API propia y a la pasarela), HSTS, nosniff, `frame-ancestors 'none'`, Referrer-Policy y Permissions-Policy, con una política relajada aparte para `/api/docs*`
- [ ] **SEC-03**: La API usa Helmet; CORS deniega por defecto y solo permite el origen local de desarrollo vía variable de entorno
- [ ] **SEC-04**: El throttling de API Gateway deja margen para el polling, es más estricto en `POST /transactions` y responde 429 con el sobre uniforme
- [ ] **SEC-05**: Las llaves privada, de integridad y de eventos viven solo en SSM SecureString, creadas con un script documentado; nunca en el repo, el bundle ni la plantilla sintetizada
- [ ] **SEC-06**: Mozilla Observatory da nota A o mejor sobre la URL de CloudFront, y el resultado queda registrado

### Infra y deploy (INF)

- [ ] **INF-01**: Un DataStack de CDK crea la tabla DynamoDB on-demand con sus GSIs
- [ ] **INF-02**: Un ApiStack de CDK despliega NestJS en Lambda (bundle ESM con esbuild, 15 s, 1024 MB) detrás de una REST API; `GET /api/products` y `/api/docs` responden en la URL desplegada
- [ ] **INF-03**: Un WebStack de CDK sirve la SPA desde S3 privado + CloudFront (OAC) con el comportamiento `/api/*` hacia API Gateway, fallback SPA con una CloudFront Function y `config.json` generado en el deploy
- [ ] **INF-04**: App y API desplegadas, conectadas y accesibles públicamente, con un comando de deploy desde un checkout limpio

### Entregables y verificación (DOC)

- [ ] **DOC-01**: El README cubre arquitectura, modelo de datos de DynamoDB (llaves, GSIs y patrones de acceso), link a Swagger, tablas de cobertura front/back del CI real, links del deploy, instrucciones locales (solo nombres de variables) y tarjetas de prueba públicas con el resultado esperado
- [ ] **DOC-02**: El README documenta las cifras de Lighthouse en mobile, el resultado de Observatory y el diseño de expiración de reservas y del webhook
- [ ] **DOC-03**: La UI se verifica en 375×667 y 320 en Chromium, Firefox y WebKit
- [ ] **DOC-04**: Un smoke E2E con Playwright en los 3 motores cubre el camino feliz y el refresco en PENDING (con la pasarela simulada a nivel de red)
- [ ] **DOC-05**: Repo público con historial progresivo: rama y PR por feature (una por plan), commits convencionales, sin rastro del nombre de marca ni de secretos en todo el `git log`

## v2 Requirements

Diferidos. Se documentan pero no entran al roadmap actual.

- **V2-01**: Registro de la URL del webhook en el dashboard de la pasarela, si existe una vía permitida
- **V2-02**: Modo oscuro con `prefers-color-scheme`
- **V2-03**: Historial de pedidos por cliente (el GSI por cliente ya lo permite)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Login o cuentas de usuario | No lo pide la spec; el cliente se identifica por email |
| Endpoints para crear o editar productos | La spec los excluye; los productos se siembran |
| Producción de la pasarela y dinero real | Siempre sandbox |
| Otros medios de pago (PSE, billeteras, etc.) | La spec pide solo tarjeta de crédito |
| Carrito multiproducto, cupones, impuestos | Un producto (con cantidad) por transacción |
| Tarifa de envío por ciudad | Se eligió tarifa fija configurada en el back |
| Flujos 3DS/redirect | No hacen falta con las tarjetas sandbox; se usa polling inline |
| Lambda que espera el estado final | API Gateway corta a 29 s; el front sondea |
| Persistir PAN/CVC/fecha en cualquier lado | Regla dura y alcance PCI |
| Frameworks CSS o kits de UI de tarjeta | Rompen el bonus de CSS propio |
| Paginación, filtros, búsqueda | Catálogo de 3-5 productos |
| Rate limiter propio en Lambda | Sin sentido en Lambda; se usa el throttling de API Gateway |
| Dominio propio | Bastan los dominios HTTPS por defecto de CloudFront y API Gateway |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FND-01 | Phase 1 | Pending |
| FND-02 | Phase 1 | Complete |
| FND-03 | Phase 1 | Complete |
| FND-04 | Phase 1 | Complete |
| FND-05 | Phase 1 | Complete |
| FND-06 | Phase 1 | Complete |
| FND-07 | Phase 1 | Complete |
| CAT-01 | Phase 5 | Pending |
| CAT-02 | Phase 5 | Pending |
| CAT-03 | Phase 5 | Pending |
| CAT-04 | Phase 5 | Pending |
| CAT-05 | Phase 5 | Pending |
| CAT-06 | Phase 2 | Pending |
| CHK-01 | Phase 5 | Pending |
| CHK-02 | Phase 5 | Pending |
| CHK-03 | Phase 5 | Pending |
| CHK-04 | Phase 5 | Pending |
| CHK-05 | Phase 5 | Pending |
| CHK-06 | Phase 5 | Pending |
| CHK-07 | Phase 5 | Pending |
| CHK-08 | Phase 5 | Pending |
| CHK-09 | Phase 5 | Pending |
| CHK-10 | Phase 5 | Pending |
| PAY-01 | Phase 5 | Pending |
| PAY-02 | Phase 5 | Pending |
| PAY-03 | Phase 5 | Pending |
| TXN-01 | Phase 4 | Pending |
| TXN-02 | Phase 4 | Pending |
| TXN-03 | Phase 4 | Pending |
| TXN-04 | Phase 4 | Pending |
| TXN-05 | Phase 2 | Pending |
| TXN-06 | Phase 4 | Pending |
| TXN-07 | Phase 7 | Pending |
| TXN-08 | Phase 2 | Pending |
| API-01 | Phase 3 | Pending |
| API-02 | Phase 3 | Pending |
| API-03 | Phase 3 | Pending |
| API-04 | Phase 3 | Pending |
| API-05 | Phase 3 | Pending |
| API-06 | Phase 3 | Pending |
| API-07 | Phase 2 | Pending |
| RES-01 | Phase 6 | Pending |
| RES-02 | Phase 6 | Pending |
| RES-03 | Phase 6 | Pending |
| RES-04 | Phase 6 | Pending |
| RES-05 | Phase 6 | Pending |
| RES-06 | Phase 6 | Pending |
| RES-07 | Phase 5 | Pending |
| SEC-01 | Phase 7 | Pending |
| SEC-02 | Phase 7 | Pending |
| SEC-03 | Phase 3 | Pending |
| SEC-04 | Phase 7 | Pending |
| SEC-05 | Phase 3 | Pending |
| SEC-06 | Phase 7 | Pending |
| INF-01 | Phase 3 | Pending |
| INF-02 | Phase 3 | Pending |
| INF-03 | Phase 7 | Pending |
| INF-04 | Phase 7 | Pending |
| DOC-01 | Phase 8 | Pending |
| DOC-02 | Phase 8 | Pending |
| DOC-03 | Phase 8 | Pending |
| DOC-04 | Phase 8 | Pending |
| DOC-05 | Phase 8 | Pending |

**Coverage:**
- v1 requirements: 63 total
- Mapped to phases: 63
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-15*
*Last updated: 2026-12-15 after roadmap creation*
