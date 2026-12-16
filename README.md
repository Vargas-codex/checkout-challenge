# Checkout Challenge

Mobile-first single-product checkout with credit-card payments (sandbox environment).

> Work in progress — this README will document architecture, data model, API (Swagger/Postman), test coverage and deployment links.

## Stack

| Layer          | Tech                                                                  |
| -------------- | --------------------------------------------------------------------- |
| Frontend       | React + Vite + Redux Toolkit (Flux), Jest                             |
| Backend        | NestJS on AWS Lambda, Hexagonal Architecture (Ports & Adapters) + ROP |
| Database       | Amazon DynamoDB                                                       |
| Infrastructure | AWS CDK (API Gateway, Lambda, DynamoDB, S3, CloudFront)               |
| Monorepo       | pnpm workspaces + Turborepo                                           |

## Repository layout

```
apps/web            React SPA
apps/api            NestJS API (Lambda)
packages/contracts  Shared API contracts (Zod schemas & types)
infra               AWS CDK stacks
```

## Getting started

```bash
pnpm install
cp .env.example .env   # fill in sandbox keys
pnpm dev
```

In local dev the SPA (Vite, `:5173`) calls the API under the same-origin `/api` base. The Vite proxy forwards `/api/*` to the Nest API on `http://localhost:3000` and strips the prefix (`/api/health` → `/health`), so no CORS is needed.

## Guards de confidencialidad y secretos

Un guard de Node sin dependencias (`scripts/guard.cjs`, reglas en `scripts/guard-core.cjs`) impide que términos prohibidos o secretos lleguen al historial. Corre en tres hooks de Husky y en CI:

| Dónde        | Qué revisa                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pre-commit` | Nombres y contenido de los archivos en staging (términos y patrones de secretos)                                                                                      |
| `commit-msg` | El mensaje del commit                                                                                                                                                 |
| `pre-push`   | Rechaza el push directo a `main`; nombre de rama `<type>/<slug>` sin términos; mensajes, autores, nombres de archivo y líneas añadidas de los commits que se publican |
| CI `guard`   | Árbol versionado, `git log --all` (mensajes, autores, refs, líneas añadidas), rama y título/cuerpo del PR                                                             |
| CI `quality` | El resultado del build en `dist/` tras compilar                                                                                                                       |

Los términos prohibidos nunca viven en archivos versionados: salen del secreto de Actions `FORBIDDEN_TERMS` o del archivo local `.guard-terms` (ignorado por git), un término por línea y `#` para comentarios. La salida del guard nunca imprime el texto encontrado, solo la regla, la ruta (con los términos tapados) y la línea.

- Sin `.guard-terms` ni variable, el guard local avisa y sigue aplicando las reglas de secretos.
- En CI, si falta el secreto el job falla, así que los PR de forks o de Dependabot fallan a propósito.
- Ramas: `<type>/<slug>` con type en `feat|fix|docs|chore|refactor|test|ci|build|perf|style|revert` (o `main`).
- `main` solo cambia por PR: el `pre-push` rechaza cualquier push cuyo destino sea `refs/heads/main`. Escape explícito y puntual: `GUARD_ALLOW_PUSH_MAIN=1 git push ...`.
- Ejecución manual: `node scripts/guard.cjs tree`, `node scripts/guard.cjs history`, `node scripts/guard.cjs dist`.

## CI y protección de rama

El workflow `ci` corre en cada pull request y en cada push a `main`, con dos jobs: `guard` (ver arriba) y `quality` (formato, lint, tests con umbral de cobertura, build y escaneo de `dist/`). Las acciones están fijadas por SHA completo de commit.

La rama `main` exige ambos checks (`guard` y `quality`) antes de integrar:

```bash
gh api -X PUT repos/{owner}/{repo}/branches/main/protection --input protection.json
```

Con `protection.json`:

```json
{
  "required_status_checks": { "strict": true, "contexts": ["guard", "quality"] },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false
}
```

Con esta configuración el dueño del repo todavía puede empujar directo a `main` desde GitHub; localmente lo impide el `pre-push`. Para exigir PR también en el servidor (pendiente de decisión del dueño del repo) bastaría con `"enforce_admins": true` y `"required_pull_request_reviews": { "required_approving_review_count": 0 }`.
