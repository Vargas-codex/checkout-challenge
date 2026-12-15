# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-15)

**Core value:** El flujo de checkout de 5 pantallas funciona de punta a punta desplegado en AWS: cobra con la pasarela sandbox, refleja el estado final real, nunca sobrevende stock y sobrevive a un refresco de página, con cobertura >80% en front y back.
**Current focus:** Phase 1: Fundaciones, CI y contratos

## Current Position

Phase: 1 of 8 (Fundaciones, CI y contratos)
Plan: 0 of TBD in current phase
Status: Ready to plan
Last activity: 2026-12-15 - Roadmap creado (8 fases, 63/63 requisitos mapeados)

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: -
- Total execution time: 0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: -
- Trend: -

## Accumulated Context

### Decisions

Las decisiones quedan registradas en PROJECT.md (Key Decisions). Decisiones recientes que afectan el trabajo:

- Sin router: el paso persistido en Redux y el `transactionId` controlan las 5 pantallas
- El sondeo por `GET /transactions/:id` es la ruta garantizada; el webhook se implementa y prueba con fixtures firmados, sin registrarlo
- Secretos en SSM SecureString (no Secrets Manager), creados fuera de banda con un script documentado
- Same-origin: CloudFront sirve `/*` desde S3 y `/api/*` desde API Gateway; `config.json` en runtime
- Expiración de reservas: conciliación perezosa en `GET /transactions/:id` (Phase 4) más barrido EventBridge (Phase 7)
- Node 24 en `engines`, `.nvmrc`, CI y Lambda
- Ramas: una rama `feat/<feature>` y un PR a `main` por plan (feature), no por fase; `git.branching_strategy: "none"` y las ramas se crean a mano al ejecutar cada plan (2026-12-15)
- Persistencia en `localStorage` (la spec lo nombra) en lugar de `sessionStorage`: sobre versionado, validado con Zod, con expiración, sin datos de tarjeta (2026-12-15)

### Pending Todos

None yet.

### Blockers/Concerns

- Contrato real de la pasarela solo con confianza MEDIUM: la sonda de la Phase 4 es obligatoria antes de escribir el adaptador
- ~~Confirmar el alcance del webhook~~ — resuelto 2026-12-15: el usuario aprobó "implementado y probado con fixtures firmados, sin registrar", documentado en el README
- Verificar en el primer PR de la Phase 1 que `contracts` se consume como fuente TS desde Jest (CJS) y Vite (ESM)
- Actualizar PROJECT.md en la próxima transición (SSM, Node >=24, `/api` same-origin, sin router)

## Session Continuity

Last session: 2026-12-15
Stopped at: Roadmap creado; listo para `/gsd:plan-phase 1`
Resume file: None
