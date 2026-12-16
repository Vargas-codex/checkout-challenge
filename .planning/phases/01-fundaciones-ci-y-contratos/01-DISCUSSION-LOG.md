# Phase 1: Fundaciones, CI y contratos - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-15
**Phase:** 01-fundaciones-ci-y-contratos
**Areas discussed:** Hogar del kernel, Guards marca/secretos, Corte en PRs y scaffold, Forma del CI

---

## Hogar del kernel

| Option | Description | Selected |
|--------|-------------|----------|
| Solo en api | `apps/api/src/shared/domain`; el front no necesita ROP | ✓ |
| packages/kernel compartido | Paquete puro que el front también importa | |
| Dentro de contracts | Rompe la regla domain ↛ contracts | |

**User's choice:** Solo en api

| Option | Description | Selected |
|--------|-------------|----------|
| VOs en el dominio de la api | Front valida forma con Zod | ✓ |
| VOs compartidos con el front | Requiere kernel compartido | |

**User's choice:** Dominio de la api

| Option | Description | Selected |
|--------|-------------|----------|
| Uniones discriminadas | `{ kind, ... }` + switch exhaustivo | ✓ |
| Clases de error | `instanceof`, frágil entre bundles | |

**User's choice:** Uniones discriminadas

---

## Guards marca/secretos

| Option | Description | Selected |
|--------|-------------|----------|
| Secreto de GitHub + archivo local ignorado | Nada versionado, ni ofuscado | ✓ |
| Regex ofuscada en el repo | Como hoy | |
| Hash de términos | No revela, pero detecta menos | |

| Option | Description | Selected |
|--------|-------------|----------|
| Script propio en Node | Una fuente de reglas, testeable, multiplataforma | ✓ |
| gitleaks + script de marca | Binario externo, dos fuentes | |
| Solo shell grep | Frágil entre plataformas | |

| Option | Description | Selected |
|--------|-------------|----------|
| pre-push + CI para nombres de rama | | ✓ |
| Solo CI | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Dejar historial, quitar del árbol | Repo ya público; patrón ofuscado | ✓ |
| Reescribir historial | filter-repo + force-push | |
| No es problema | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Sin archivo local: avisar y seguir | CI es la barrera real | ✓ |
| Bloquear (fail-closed) | | |

---

## Corte en PRs y scaffold

| Option | Description | Selected |
|--------|-------------|----------|
| 5 features | toolchain/CI, guards, api, web, contracts | ✓ |
| 3 features | PRs más grandes | |
| Lo decide el planner | | |

| Option | Description | Selected |
|--------|-------------|----------|
| api: Nest mínimo con createApp() + /health | Valida Nest 12 + Jest ESM temprano | ✓ |
| api: solo kernel + Jest | | |

| Option | Description | Selected |
|--------|-------------|----------|
| web: Vite + React + store Redux vacío | Valida env stub y consumo de contracts | ✓ |
| web: sin Redux | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Umbral en jest.config de cada app + check de CI | | ✓ |
| Reordenar: CI al final | | |

| Option | Description | Selected |
|--------|-------------|----------|
| toolchain/CI → guards → api → web → contracts | | ✓ |
| toolchain/CI → contracts → api → web → guards | | |
| Lo decide el planner | | |

---

## Forma del CI

| Option | Description | Selected |
|--------|-------------|----------|
| Jobs paralelos guard ‖ quality | | ✓ |
| Un solo job | | |
| Matriz por app | | |

| Option | Description | Selected |
|--------|-------------|----------|
| pull_request + push a main | | ✓ |
| Solo pull_request | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Protección de rama con gh, documentada | | ✓ |
| No | | |

| Option | Description | Selected |
|--------|-------------|----------|
| contracts con tests y umbral 80 | | ✓ |
| Sin umbral propio | | |

---

## Claude's Discretion

- Nombres de archivos del guard, del secret y del archivo local de términos
- `eslint-plugin-boundaries` vs `no-restricted-imports`
- Contenido inicial exacto de contracts y helpers extra de Result
- Ubicación de los tests del guard; texto de la PR template; regex de ramas

## Deferred Ideas

None.
