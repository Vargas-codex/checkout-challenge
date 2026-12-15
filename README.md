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
