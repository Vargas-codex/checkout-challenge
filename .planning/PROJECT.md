# Checkout Challenge

## What This Is

SPA mobile-first para comprar un producto con tarjeta de crédito a través de una pasarela de pagos externa (siempre en ambiente sandbox). El cliente ve el catálogo y el stock, ingresa tarjeta y datos de entrega, revisa un resumen con tarifas, paga y ve el resultado, y vuelve al producto con el stock actualizado. Es la solución a un reto técnico FullStack de un proceso de selección: la evalúa un equipo de ingeniería con una rúbrica de puntos.

## Core Value

El flujo de checkout de 5 pantallas funciona de punta a punta **desplegado en AWS**: cobra con la pasarela sandbox, refleja el estado final real, nunca sobrevende stock y sobrevive a un refresco de página, con cobertura >80% en front y back.

## Objetivo de evaluación

Meta: **≥100 puntos** (base 100 + bonus 50). Entregar lo antes posible, sin fecha fija, sin sacrificar estándares.

| Rubro | Pts | Cómo se gana aquí |
|---|---|---|
| README completo | 5 | Arquitectura, modelo de datos DynamoDB, Swagger público, cobertura front/back, links del deploy, instrucciones locales |
| Imágenes rápidas, sin desbordes | 5 | webp/avif, `width`/`height` fijos, lazy loading, `srcset`; nada se sale del viewport (mín. iPhone SE 375×667 CSS px) |
| Flujo completo | 20 | 5 pantallas, pago sandbox real, estado final, stock actualizado, recuperación al refrescar |
| API correcta | 20 | Recursos products/stock, transactions, customers, deliveries; distintos métodos HTTP; códigos de estado correctos; validaciones de casos reales |
| Cobertura >80% | 30 | Jest en web y api, umbral forzado en CI desde la fase 1 |
| Deploy | 20 | CDK: S3+CloudFront (web), Lambda+API Gateway (api), DynamoDB; app y API conectadas |
| Bonus OWASP/HTTPS/headers | 5 | HTTPS, CSP/HSTS/etc. vía CloudFront response headers policy, Helmet, rate limiting, CORS restringido; verificar con Mozilla Observatory |
| Bonus responsive/cross-browser | 5 | Mobile-first, breakpoints, probado en Chromium/Firefox/WebKit |
| Bonus CSS | 10 | CSS propio con flexbox/grid, design tokens (custom properties), sin framework CSS |
| Bonus clean code | 10 | TS estricto, ESLint, nombres claros, módulos pequeños |
| Bonus hexagonal | 10 | Dominio / aplicación (casos de uso + puertos) / infraestructura (adaptadores) en el back |
| Bonus ROP | 10 | Casos de uso que encadenan `Result<T, E>` (map/flatMap), sin excepciones para control de flujo |

## Requirements

### Validated

- ✓ Esqueleto del monorepo: pnpm workspaces + Turborepo, TS estricto, ESLint/Prettier, Husky + commitlint, guard pre-commit del nombre de marca (existente)
- ✓ Base estricta: CI en Node 24 (lint, typecheck, test:cov, build) que falla bajo 80% de cobertura en cada paquete, guards de términos prohibidos y secretos (hooks + CI), protección de `main`, API NestJS 12 y web React 19 + Redux con Jest/swc, kernel Result y value objects, contratos Zod compartidos (`@checkout/contracts`) — Validated in Phase 1: Fundaciones, CI y contratos

### Active

**Flujo de producto (web)**
- [ ] Página 1: lista corta de productos (seed de 3-5) y detalle con descripción, precio (COP), imagen y unidades en stock
- [ ] Selector de cantidad 1..N acotado por el stock y por un máximo por pedido
- [ ] Botón "Pay with credit card" que abre un modal con datos de tarjeta + datos de entrega
- [ ] Validación de tarjeta: Luhn, fecha de vencimiento futura, CVC (3-4 dígitos), titular; detección de VISA/MasterCard con su logo
- [ ] Validación de datos de entrega (nombre, email, teléfono, dirección, ciudad, etc.) pensando en casos reales
- [ ] Tokenización de la tarjeta directo desde el front contra la pasarela con la llave pública; al backend solo llega el token
- [ ] Resumen en un componente backdrop (patrón Material) con monto del producto × cantidad + tarifa base fija + tarifa de envío fija + total, y botón Pagar
- [ ] Pantalla de estado final (APPROVED / DECLINED / ERROR / VOIDED) con detalle de la transacción
- [ ] Volver a la página de producto con el stock actualizado (refetch)
- [ ] Recuperación al refrescar: estado de Redux persistido; nunca se guarda el número completo de tarjeta ni el CVC (solo token, marca y últimos 4)
- [ ] Al refrescar con una transacción PENDING, se reanuda el polling y se llega al estado final

**API (NestJS en Lambda)**
- [ ] `GET /products`, `GET /products/:id` (stock incluido); sin endpoint para crear productos (seed)
- [ ] `POST /customers` (upsert idempotente por email), `GET /customers/:id`
- [ ] `POST /transactions`: valida entrada, recalcula el total en el servidor (nunca confía en el monto del front), reserva stock con escritura condicional, crea la transacción PENDING con referencia única y devuelve el número (201)
- [ ] Tras crear el PENDING: obtiene el token de aceptación, calcula la firma de integridad SHA256 y crea la transacción en la pasarela
- [ ] `GET /transactions/:id`: si sigue PENDING consulta la pasarela; al llegar a estado final aplica el desenlace de forma idempotente
- [ ] Desenlace APPROVED: transacción actualizada + delivery creada y asignada al cliente (la reserva de stock se vuelve definitiva). DECLINED/ERROR/VOIDED: transacción actualizada + stock liberado. Todo atómico (DynamoDB TransactWrite)
- [ ] `POST /webhooks/payment-events`: recibe eventos de la pasarela, verifica el checksum con la llave de eventos y aplica el mismo desenlace idempotente
- [ ] `GET /deliveries/:id` (y/o por transacción) con los datos de entrega y su estado
- [ ] Códigos HTTP correctos (200/201/400/404/409/422/429/502) y errores con forma uniforme
- [ ] Swagger/OpenAPI público

**Arquitectura y calidad**
- [ ] Back hexagonal: dominio puro, casos de uso con puertos, adaptadores (DynamoDB, pasarela, reloj, ids); controllers solo traducen HTTP ↔ caso de uso
- [ ] Casos de uso en ROP con un tipo `Result` propio (ok/err, map, flatMap, match)
- [ ] `packages/contracts`: esquemas Zod compartidos por front y back (requests, responses, enums de estado)
- [ ] Front en Redux Toolkit (Flux): slices por dominio, thunks para efectos, selectores; persistencia filtrada
- [ ] Jest en web y api con cobertura >80% (statements/branches/functions/lines), umbral forzado en CI (GitHub Actions) desde la fase 1
- [ ] Seed de productos dummy en DynamoDB (script reproducible)

**Seguridad (OWASP)**
- [ ] HTTPS en todo (CloudFront + API Gateway)
- [ ] Headers de seguridad: CSP estricta (permitiendo solo la API propia y la de la pasarela), HSTS, X-Content-Type-Options, frame-ancestors, Referrer-Policy, Permissions-Policy, vía CloudFront response headers policy; Helmet en la API
- [ ] Rate limiting (throttling de API Gateway) y CORS restringido al dominio de CloudFront
- [ ] Llave privada, llave de integridad y llave de eventos solo en AWS Secrets Manager/SSM; nunca en el bundle del front ni en el repo
- [ ] Revisión con Mozilla Observatory (nota objetivo A o mejor)

**Infra y deploy**
- [ ] AWS CDK en `infra/`: bucket S3 privado + CloudFront (OAC), Lambda + API Gateway, DynamoDB, secretos
- [ ] Deploy de app y API conectadas y accesibles públicamente
- [ ] Pipeline de CI: lint, typecheck, test con cobertura y build en cada PR

**Entregables**
- [ ] README: arquitectura, modelo de datos DynamoDB, link a Swagger público, tablas de cobertura front/back, links del deploy, instrucciones locales
- [ ] Repo público en GitHub con historial progresivo: rama + PR por feature (lo recomienda la spec): cada plan GSD es una feature, con rama `feat/<feature>`, PR a `main` y merge antes de empezar la siguiente, commits convencionales

### Out of Scope

- Login o cuentas de usuario — no lo pide la spec; el cliente se identifica por email
- Endpoint para crear o editar productos — la spec lo excluye explícitamente (seed)
- Ambiente de producción de la pasarela y dinero real — siempre sandbox
- Otros medios de pago (PSE, Nequi, etc.) — la spec pide solo tarjeta de crédito
- Carrito multiproducto — un producto (con cantidad) por transacción
- Tarifa de envío por ciudad — se eligió tarifa fija configurada en el back
- Pruebas E2E automatizadas como requisito — la rúbrica pide unitarias con Jest; E2E solo si sobra tiempo
- Dominio propio — basta con los dominios por defecto de CloudFront y API Gateway (ambos HTTPS)

## Context

- Reto técnico de un proceso de selección; la spec completa vive fuera del repo (PDF local). La revisan ingenieros que miran el código, el historial de git, el README y la app desplegada.
- La pasarela de pagos ofrece una API REST con: llave pública (tokenizar tarjetas y consultar el merchant para obtener los tokens de aceptación de términos y de datos personales), llave privada (crear y consultar transacciones), llave de integridad (firma SHA256 de `reference + amount_in_cents + currency [+ expiration]`) y llave de eventos (checksum de webhooks). Todo contra la URL sandbox de la pasarela.
- La cuenta de pruebas de la pasarela es compartida entre candidatos: integrar solo con llaves de API, nunca con login en el dashboard.
- La tarjeta de prueba aprobada y la declinada de sandbox se documentan en el README con números públicos de prueba (no secretos).
- El usuario tiene cuenta de AWS propia (free tier).
- Monorepo existente: `apps/web`, `apps/api`, `packages/contracts`, `infra` (vacíos); pnpm 10, Node ≥22, TypeScript 6, ESLint 10, Turborepo 2.
- La API Gateway REST corta a 29 s, así que el polling al estado final lo hace el front contra la API (nunca una Lambda esperando).

## Constraints

- **Confidencialidad (REGLA DURA)**: el nombre de la empresa evaluadora y el de la pasarela NUNCA aparecen en ningún archivo, commit, rama, PR ni en el nombre del repo. Usar "payment provider"/"pasarela de pagos". El pre-commit lo bloquea.
- **Secretos (REGLA DURA)**: llaves, URLs del sandbox y credenciales nunca en archivos versionados (incluido `.planning/`). Solo en `.env` (ignorado) y AWS Secrets Manager/SSM. Siempre sandbox.
- **Historial (REGLA DURA)**: rama + PR por feature (lo recomienda la spec): cada plan GSD es una feature, con rama `feat/<feature>`, PR a `main` y merge antes de empezar la siguiente; commits convencionales y progresivos. Un repo sin historial se anula por fraude.
- **Stack (REGLA DURA)**: React (front) y NestJS (back), únicamente. Redux obligatorio. Jest obligatorio en ambos, no Vitest.
- **Cobertura**: >80% en front y back, forzada en CI desde la fase 1 (los umbrales nunca se bajan para pasar).
- **Mobile-first**: viewport mínimo de referencia iPhone SE (750×1334 físicos = 375×667 CSS px); nada se sale de la UI.
- **Costo**: AWS free tier; serverless (Lambda + DynamoDB on-demand), sin VPC ni NAT.
- **Datos de tarjeta**: el PAN completo y el CVC nunca tocan el backend, el storage ni los logs; solo el token de la pasarela, la marca y los últimos 4.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Monorepo pnpm + Turborepo (web, api, contracts, infra) | Un solo repo/proyecto GSD, contratos compartidos, CI único | ✓ Good |
| DynamoDB + Lambda (sin RDS) | Free tier, sin VPC/NAT, escrituras condicionales/transaccionales para el stock | — Pending |
| Reservar stock al crear el PENDING (decremento condicional), liberarlo si falla | Cero sobreventa entre la creación y el resultado; atómico con TransactWrite | — Pending |
| Estado final: el front sondea `GET /transactions/:id` + webhook firmado de la pasarela | El polling evita el timeout de 29 s; el webhook da una segunda vía robusta; desenlace idempotente compartido | — Pending |
| Catálogo de 3-5 productos (lista + detalle) | El seed y `GET /products` tienen sentido y el flujo luce completo | — Pending |
| Tarifas base y de envío fijas, el total se recalcula en el back | Nunca confiar en montos del cliente; config simple y testeable | — Pending |
| Cantidad 1..N acotada por stock y máximo por pedido | Ejercita la reserva atómica y la validación | — Pending |
| Customer por upsert idempotente de email | Sin login; realista; permite historial | — Pending |
| Tokenización de tarjeta en el front con la llave pública | El PAN/CVC nunca llega al back (alcance PCI mínimo) | — Pending |
| `Result` propio para ROP (sin dependencia pesada) | Control total, fácil de testear y explicar | — Pending |
| Zod en `packages/contracts` | Una fuente de verdad para validación front/back y tipos | — Pending |
| CSS propio (custom properties + flexbox/grid), sin framework CSS | Suma al bonus de CSS; el backdrop se implementa a mano siguiendo el patrón Material | — Pending |
| Headers de seguridad en CloudFront response headers policy | Aplica a la SPA estática; nota alta en Mozilla Observatory | — Pending |
| Rama + PR por feature (un plan GSD = una feature), no por fase | Lo recomienda la spec; historial progresivo con PRs pequeños | — Pending |
| Persistencia en `localStorage` con sobre versionado y expiración | La spec nombra localStorage; recupera el flujo incluso al reabrir la pestaña | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-16 after Phase 1 (Fundaciones, CI y contratos)*
