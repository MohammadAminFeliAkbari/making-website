# Website Builder — Technical Documentation

> Repository analysis snapshot: 2026-12-17. This document describes the code currently present. The root package is a backend monorepo; `front/` is a separate Next.js application. There are no Dockerfiles or production deployment manifests in the repository.

## Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Repository Structure](#3-repository-structure)
4. [System Architecture](#4-system-architecture)
5. [Frontend Architecture](#5-frontend-architecture)
6. [Backend Architecture](#6-backend-architecture)
7. [Microservices Architecture](#7-microservices-architecture)
8. [API Gateway](#8-api-gateway)
9. [Database Architecture](#9-database-architecture)
10. [ORM and Data Access](#10-orm-and-data-access)
11. [Message Broker](#11-message-broker-and-event-driven-architecture)
12. [Authentication and Security](#12-authentication-and-security)
13. [Business Workflows](#13-important-business-workflows)
14. [Docker and Infrastructure](#14-docker-and-infrastructure)
15. [Environment Configuration](#15-environment-configuration)
16. [API Reference](#16-api-documentation)
17. [Error Handling and Logging](#17-error-handling-and-logging)
18. [Testing](#18-testing)
19. [Build and Development](#19-build-run-and-development-guide)
20. [Deployment](#20-deployment-architecture)
21. [Architecture and Patterns](#21-architectural-decisions-and-design-patterns)
22. [Limitations and Technical Debt](#22-current-limitations-and-technical-debt)
23. [Glossary](#23-glossary)

## 1. Project Overview

This project is an AI-assisted website builder. Users register, create projects from templates, submit prompts for code generation, inspect job status, run local previews, download project archives, and inspect wallet credits. The backend is a NestJS monorepo with user, project manager, AI generation, and billing applications. The separate Next.js frontend calls each backend application through Next rewrite rules.

Generation runs `gapcode` as a child process in a project workspace. RabbitMQ carries generation and usage events. PostgreSQL stores users/projects/generation jobs and billing data, using separate Prisma schemas but a single Compose PostgreSQL instance by default. Local preview starts project npm scripts on the backend host.

Key entry points: `src/main.ts` is a legacy/root Nest app; the build/start scripts target `apps/*`. `front/app` contains the UI. Root `README.md`, `package.json`, `nest-cli.json`, `.env.example`, `docker-compose.yml`, and Prisma schemas/migrations define the practical setup. The root legacy app is not part of the four-service build script.

```mermaid
flowchart LR
  Browser --> Next[Next.js :3000]
  Next -->|rewrite /backend/auth| User[User Service :3001]
  Next -->|rewrite /backend/projects| PM[Project Manager :3002]
  Next -->|rewrite /backend/generations| AI[AI Generation :3003]
  Next -->|rewrite /backend/billing| Bill[Billing :3004]
  User & PM & AI & Bill --> PG[(PostgreSQL)]
  User & PM & AI & Bill <-->|topic events| MQ[(RabbitMQ)]
  AI --> GapCode[GapCode executable]
  PM --> Workspace[Workspace files and local preview processes]
```

## 2. Technology Stack

| Layer | Technology | Purpose | Where Used |
|---|---|---|---|
| Frontend | Next.js 16, React 19, TypeScript | User interface, routing, API rewrites | `front/` |
| Backend | NestJS 12, Express adapter, TypeScript | HTTP services and DI modules | `apps/*`, root `src/` |
| Database | PostgreSQL 16 | Persistent relational data | Compose; Prisma datasources |
| ORM | Prisma 6 | Schema, migrations, generated clients | `prisma/`, billing Prisma schema |
| Message broker | RabbitMQ 3.13, AMQP via amqplib | Durable topic event transport | `libs/messaging/` |
| Authentication | JWT, bcryptjs | Password login and bearer-token validation | `apps/user-service`, `libs/auth` |
| Validation/API docs | class-validator, class-transformer, Swagger | DTO validation and OpenAPI UI | Nest bootstraps and DTOs |
| Infrastructure | Docker Compose | Local PostgreSQL and RabbitMQ | `docker-compose.yml` |
| AI generation | GapCode CLI | Prompt-to-code execution | `apps/ai-generation/` |
| Workspace archive | archiver | Project ZIP download stream | Project manager |
| Tests | Vitest, Supertest, Nest testing | Unit and E2E checks | root config and app specs |

## 3. Repository Structure

```text
apps/
  user-service/src/{auth,users,health}       Registration, JWT, profile, events
  project-manager/src/{projects,health}       Project ownership, generation requests, builds/previews/downloads
  ai-generation/src/{generation,health}       GapCode execution and generation reads
  billing-service/src/{wallets,settlement}    Wallet API, usage settlement, billing Prisma schema
libs/
  auth/                                        JWT guard and current-user helpers
  common/src/contracts/                        Shared event envelope and event names
  database/                                    Main Prisma service/module
  messaging/                                   RabbitMQ event bus
prisma/                                        Main Prisma schema and migrations
front/app/                                     Next.js routes and page components
front/components/                              UI building blocks and workspace
front/lib/api.ts                               API types, token storage, fetch helpers
src/                                           Legacy/root Nest application
templates/                                     Sample frontend projects copied for workspaces
workspaces/                                    Local generated/project workspace root
 docs/architecture/                            Architecture notes already present
 test/                                         Root E2E test
```

Other important files: `nest-cli.json` maps Nest monorepo apps; root `tsconfig*.json` configures TypeScript; `vitest.config*.ts` configures tests; `run.sh` exists but its contents were not relied on as the canonical service workflow. `front/next.config.ts` contains the routing proxy rewrites. There are no Dockerfiles. `templates/E-commerce` and `templates/sample-fronted` are independent Vite React templates.

## 4. System Architecture

The frontend is a browser application served by Next.js. The Next server rewrites `/backend/auth/*`, `/backend/projects/*`, `/backend/generations/*`, and `/backend/billing/*` to independently hosted backend URLs. This is a path proxy, not a standalone API Gateway service. Each Nest app serves `/api`, validates DTOs globally, and publishes Swagger at `/api/docs`.

The project manager owns project metadata and local preview lifecycle. AI generation owns generation execution/status and invokes GapCode. User service owns credentials. Billing owns wallet/ledger/usage/pricing records. Cross-service communication mixes synchronous HTTP (project manager to billing eligibility) and RabbitMQ events (generation and wallet/usage flows).

```mermaid
flowchart TB
  subgraph UI
    Browser --> Next
  end
  Next --> UserAPI[User HTTP API]
  Next --> PMAPI[Project Manager HTTP API]
  Next --> AIAPI[AI Generation HTTP API]
  Next --> BillAPI[Billing HTTP API]
  UserAPI --> MainDB[(Postgres / main schema)]
  PMAPI --> MainDB
  AIAPI --> MainDB
  BillAPI --> BillDB[(Postgres / billing schema)]
  UserAPI & PMAPI & AIAPI & BillAPI <--> Broker[RabbitMQ topic exchange]
  AIAPI --> CLI[GapCode]
  PMAPI --> Local[Workspaces and preview processes]
```

## 5. Frontend Architecture

The frontend is a client-oriented Next.js App Router application. Routes include `/`, `/auth/login`, `/auth/register`, `/dashboard`, `/admin`, `/create`, `/project/[projectId]`, and `/projects/[id]`; `front/app/layout.tsx` is the root layout. UI logic is organized in `front/components/` (`home-page`, `builder-app`, `admin-dashboard`, `credit-payment-admin`, `create-from-prompt`, `workspace/project-workspace`). The admin route calls User Service `GET /api/auth/me` before rendering and exposes role/wallet, credit package, and payment management to ADMIN users. Billing package routes and the new read-only admin payment list enforce backend ADMIN authorization. No separate state-management library is present; pages/components and browser session storage hold state.

`front/lib/api.ts` centralizes typed fetch calls. `tokenStore` uses `sessionStorage` key `forma.accessToken`; requests include JSON content type and bearer token, disable cache, clear token and redirect on 401, and throw `ApiError` for non-success. ZIP downloads use a separate blob path. API endpoint paths used are listed in section 16. The Next rewrites map to service URLs from `USER_SERVICE_URL`, `PROJECT_MANAGER_URL`, `AI_GENERATION_URL`, `BILLING_SERVICE_URL` (localhost defaults 3001–3004).

Authentication forms are under `front/app/auth/*`; request DTO validation is server-side via Nest pipes. No client-side validation library is installed. `front/next.config.ts` sets `typescript.ignoreBuildErrors: true`, so `next build` itself does not enforce TS correctness; root frontend `npm run typecheck` does. Frontend `.env.example` is present; it should be consulted alongside `next.config.ts` for runtime settings. No frontend Docker/deployment config exists.

## 6. Backend Architecture

Each application has `main.ts`, `app.module.ts`, feature modules, controllers, and providers. The Nest DI container wires services, Prisma providers, guards, and event consumers. Each `main.ts` applies global `/api` prefix and `ValidationPipe({ whitelist: true, transform: true })`; Swagger is configured per app. Authenticated controllers use shared `JwtAuthGuard`, `@CurrentUser`, and `AuthenticatedUser` from `libs/auth`.

HTTP lifecycle: Nest bootstrap binds the configured port; global prefix and validation are applied; router resolves controller; guards validate bearer JWT; DTO validation/transformation runs; controller delegates to injected service; service performs Prisma, filesystem/process, HTTP, or RabbitMQ work; Nest serializes returned values or emits framework HTTP errors. There is no custom global exception filter/interceptor evident in the application modules.

The shared main Prisma provider is `libs/database/src/prisma.service.ts`; billing has its own generated Prisma client/provider. Feature modules register controllers/providers; configuration comes from `@nestjs/config` and environment variables.

## 7. Microservices Architecture

### User Service

Entry `apps/user-service/src/main.ts`, default port 3001. `auth` module contains `AuthController`, `AuthService`, DTOs; users module includes an event consumer; health module exposes liveness. It stores `User` in the main schema, normalizes email, hashes passwords with bcryptjs, signs JWTs, and exposes registration/login/me. It publishes user lifecycle events through the shared event bus. Its `UserEventsConsumer` only logs `project.created` when enabled; no business action is performed for that event.

### Project Manager

Entry `apps/project-manager/src/main.ts`, default port 3002. `projects` module includes controller, project service, billing eligibility service, project build service, archive download service, DTOs, and event consumer. It owns project/user ownership and generation-job records in the main database; copies configured starter templates into `WORKSPACES_ROOT`, checks billing synchronously before enqueueing generation, and publishes generation requests. It consumes completion/failure events, updates job/project state, and builds/starts preview after success. Preview executes local npm scripts and uses available ports in configured range. This execution model is explicitly documented as intended for trusted local projects.

### AI Generation

Entry `apps/ai-generation/src/main.ts`, default port 3003. `generation` module includes execution service, read controller and event consumer. It consumes generation requests when enabled, runs configured GapCode executable with timeout/workspace context, records status/output in main schema, and publishes completion/failure plus usage event where usage data is available. REST API lists/gets user-owned jobs; there is no REST endpoint to submit a generation (that is on Project Manager).

### Billing Service

Entry `apps/billing-service/src/main.ts`, default port 3004. Modules include wallet, settlement, health, custom Prisma module/provider, and admin guard. It owns wallet, immutable credit transactions, AI usage, and model pricing records in its billing schema. Wallet event consumer initializes signup credits on `users.user.created.v1`; settlement consumer handles `ai.generation.usage.v1`. User routes require JWT; admin adjustment additionally checks configured admin emails. Project Manager calls billing synchronously for eligibility.

### Service relationship

```mermaid
flowchart LR
  Frontend -->|HTTP via Next rewrites| User
  Frontend -->|HTTP via Next rewrites| PM
  Frontend -->|HTTP via Next rewrites| AI
  Frontend -->|HTTP via Next rewrites| Billing
  PM -->|HTTP eligibility check| Billing
  User -->|user events| MQ[(RabbitMQ)]
  PM -->|generation.requested| MQ
  MQ -->|generation request| AI
  AI -->|completed / failed| MQ
  MQ -->|result| PM
  AI -->|usage| MQ
  MQ -->|usage settlement| Billing
  MQ -->|user created| Billing
```

## 8. API Gateway

There is no dedicated gateway application. `front/next.config.ts` implements development/runtime path rewrites in the Next server, mapping frontend paths to service URLs. This supplies one browser-facing origin but is not backend service discovery. Direct APIs remain exposed on service ports, each with its own `/api` prefix and Swagger `/api/docs`. JWT verification happens within consuming services. CORS is explicitly enabled in the user service from `CORS_ORIGINS`; other service bootstraps do not call `enableCors` (browser traffic normally reaches them through Next rewrites).

## 9. Database Architecture

PostgreSQL 16 is defined in `docker-compose.yml`, with host port 5000 and persistent volume `postgres-data`. Both Prisma datasources default to the same database URL/database, but use separate schemas and migration histories: `prisma/schema.prisma` and `apps/billing-service/prisma/schema.prisma`. This is a shared PostgreSQL server/database deployment with logically separate schemas/clients, not separate database servers. Credentials shown in Compose are development defaults; no secrets are reproduced here.

Main schema entities: `User` (UUID, unique email, password hash, `UserRole`); `Project` (UUID, folder name unique, build/runtime state); `ProjectUser` (one-to-one project owner mapping, userId indexed); `GenerationJob` (UUID, project/user IDs, prompt and execution status, indexes on user/time and project/status). `User.role` defaults to `USER`; the migration adds a non-null enum with that default so existing rows are preserved and receive `USER`. ProjectUser has FK to Project with cascade delete; project/user and generation IDs are scalar references without declared cross-model foreign keys. Project owner is one-to-one. Project previewPort is unique nullable.

Billing entities: `Wallet` (unique userId and balance); `CreditTransaction` (unique idempotencyKey, amount/type/description, indexes by user/time, generation, type/time); `AIUsage` (unique generationId, token/cost/pricing/status fields); `ModelPricing` (unique provider/model/pricingVersion). Cross-schema user/generation IDs are identifiers, not Prisma relations. Migrations are committed SQL under each schema's `migrations/` folder and applied with Prisma migrate commands.

```mermaid
erDiagram
  Project ||--o| ProjectUser : ownership
  User { UUID id PK; string email UK; string passwordHash }
  Project { UUID id PK; string folderName UK; string status; int previewPort UK }
  ProjectUser { UUID id PK; UUID projectId FK_UK; UUID userId }
  GenerationJob { UUID id PK; UUID projectId; UUID userId; string status; string prompt }
  Wallet { UUID id PK; UUID userId UK; int balance }
  CreditTransaction { UUID id PK; string idempotencyKey UK; UUID userId; UUID generationId; int amount }
  AIUsage { UUID id PK; UUID generationId UK; UUID userId; decimal costUsd }
  ModelPricing { UUID id PK; string provider; string model; string pricingVersion }
```

Transaction boundaries are implemented in service methods where Prisma `$transaction` is used (notably wallet ledger/balance updates); review the relevant `wallet.service.ts` and `settlement.service.ts` for exact operation semantics. No cross-service distributed transaction is implemented.

## 10. ORM and Data Access

Prisma is used by all database-backed services. The main generated client derives from root schema and `DATABASE_URL`; billing generates to `apps/billing-service/src/generated/prisma` and uses `BILLING_DATABASE_URL`. `DbService`/`PrismaService` providers connect on module init and disconnect on shutdown. CRUD is issued directly through generated model clients in service classes; a separate repository abstraction is not evident. Migration and client generation scripts are in root `package.json`. `npm run db:seed:admin` idempotently creates or promotes the account configured with `ADMIN_EMAIL` and `ADMIN_PASSWORD`; it only sets the password at creation, preserving an existing account's password when promoting it.

## 11. Message Broker and Event-Driven Architecture

RabbitMQ uses durable topic exchange `website-builder.events`. `EventBusService` publishes persistent JSON envelopes with `eventId`, `eventType`, `occurredAt`, `correlationId`, and `payload`; publisher waits for confirms. Consumers declare durable named queues, bind each queue to `#`, prefetch 10, acknowledge successful handlers, and `nack(requeue=false)` failures. No dead-letter exchange/retry policy is configured in the shared event bus. Consumers are disabled unless `RABBITMQ_CONSUMER_ENABLED=true`.

| Event | Producer | Consumer | Purpose | Payload |
|---|---|---|---|---|
| `users.user.created.v1` | User service | Billing wallet consumer | Initialize signup wallet | userId (event payload) |
| `project.created` | Project Manager | User consumer | Observed/logged project creation | Project event payload (inspect producer for exact shape) |
| `ai.generation.requested.v1` | Project Manager | AI Generation | Run prompt for project | generationId, projectId, userId, prompt (service contract) |
| `generation.started` | AI Generation | No active consumer identified | Generation started notification | implementation-defined |
| `generation.completed` | AI Generation | Project Manager | Mark completion and trigger build | projectId/userId and job identifiers/output data |
| `generation.failed` | AI Generation | Project Manager | Mark failure | projectId/userId and failure details |
| `ai.generation.usage.v1` | AI Generation | Billing settlement | Charge/report usage | GenerationUsage structure in settlement service |
| `project.deleted` | Project Manager | No active consumer identified | Project deletion event | implementation-defined |
| `user.logged_in` | User service | No active consumer identified | Login event | user identifier/email |

The shared contract constant list and actual producer call sites are authoritative; some event names have no active subscriber. Event queues bind to every routing key, then consumers filter in handlers. There is no configured DLQ or retry loop. `CreditTransaction.idempotencyKey` and unique generation ID in AIUsage provide database-level duplicate protection where settlement uses them.

```mermaid
sequenceDiagram
  participant PM as Project Manager
  participant MQ as RabbitMQ
  participant AI as AI Generation
  participant B as Billing
  PM->>MQ: publish generation requested
  MQ->>AI: deliver to ai-generation.events
  AI->>AI: run GapCode and persist job
  AI->>MQ: publish completed/failed and usage
  MQ->>PM: deliver completion/failure
  PM->>PM: update job/project and start preview
  MQ->>B: deliver usage
  B->>B: settle wallet and ledger
```

## 12. Authentication and Security

Registration accepts email/password DTO, normalizes email, hashes password with bcryptjs, persists `USER` (request `role` is not DTO-whitelisted), and returns signed JWT plus safe profile. Login checks password hash and returns the same token/profile shape; invalid credentials are generic unauthorized. JWT includes `sub`, `email`, `role`, and `jti`; JWT secret and expiry are environment configuration. `JwtAuthGuard` validates the signature and attaches claims; controllers derive identity from `sub`. Legacy tokens without `role` remain valid for ordinary authenticated routes; `RolesGuard` denies them on role-restricted routes. Roles are signed claims and are not looked up in other services. A changed role therefore takes effect on the next login/token issuance; an existing token can retain its prior authorization until configured expiration (default one hour). This avoids adding User Service database access to Project Manager, AI Generation, and Billing. Project services enforce ownership using the authenticated user ID. Billing wallet reads use JWT identity, and wallet adjustment uses shared `ADMIN` role authorization.

`libs/auth` exports `UserRole` (`ADMIN`, `USER`), `@Roles(...roles)`, and `RolesGuard`. Restricted routes use `@UseGuards(JwtAuthGuard, RolesGuard)` so authentication executes first. Routes without role metadata keep existing behavior. User Service owns role assignments and exposes `PATCH /api/users/:userId/role` for ADMIN callers; it validates the enum, checks target existence, refuses self role changes, and returns only safe profile fields. Registration cannot select roles and there is no profile update path that writes role.

Frontend stores token only in sessionStorage (not persistent localStorage), adds bearer headers, and clears/redirects after 401. Global validation strips non-whitelisted DTO fields. Security limitations verified in source/config: development Compose credentials are static; `.env` files exist locally but are not documented as production secret management; no rate limiting or refresh-token flow was found; admin authorization is email-list based; local preview runs generated lifecycle scripts directly on the host. Do not expose `.env` contents.

```mermaid
sequenceDiagram
  participant U as Browser
  participant N as Next.js
  participant S as User Service
  participant DB as PostgreSQL
  U->>N: POST /backend/auth/login
  N->>S: rewrite to /api/auth/login
  S->>DB: find user by normalized email
  S->>S: bcrypt compare and sign JWT
  S-->>U: accessToken + safe user
  U->>U: save token in sessionStorage
  U->>N: protected request with Bearer token
  N->>S: rewrite request
  S->>S: JwtAuthGuard verifies token
  S-->>U: protected response
```

## 13. Important Business Workflows

### Prompt generation and preview

User submits prompt from project UI. Frontend calls `POST /backend/projects/:id/generations`; Project Manager verifies ownership and billing eligibility over HTTP, persists queued job, publishes generation request, and returns generation ID/status. AI consumes, runs GapCode, stores output/status and publishes completion/failure. Project Manager consumes result, updates state; on success it installs dependencies and starts project preview. Frontend polls project/generation endpoints and displays preview URL.

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant PM as Project Manager
  participant DB as Main PostgreSQL
  participant Bill as Billing
  participant MQ as RabbitMQ
  participant AI as AI Generation
  UI->>PM: POST project generations (JWT)
  PM->>Bill: synchronous wallet eligibility
  Bill-->>PM: eligible / unavailable
  PM->>DB: create queued generation job
  PM->>MQ: publish generation.requested
  PM-->>UI: generationId, QUEUED
  MQ->>AI: deliver request
  AI->>AI: execute GapCode; persist output
  AI->>MQ: completion/failure (+ usage)
  MQ->>PM: completion/failure
  PM->>DB: update project/job; build on success
  UI->>PM: poll project and generation state
  PM-->>UI: state and preview URL
```

### Wallet and usage settlement

After registration, user-created event allows Billing to create signup wallet/ledger record. After AI reports usage, Billing consumes usage and settles transactionally; duplicate protection is based on unique idempotency/generation keys. User reads own balance/history; admin may adjust wallet with reason.

### Project download

Authenticated owner requests `GET /api/projects/:projectId/download`. Project Manager prepares archive and streams ZIP using `archiver` and `project-archive-stream.ts`; frontend saves returned blob.

## 14. Docker and Infrastructure

`docker-compose.yml` defines only PostgreSQL and RabbitMQ, with named persistent volumes and health checks. PostgreSQL maps host 5000 to container 5432; RabbitMQ maps 5672 and management UI 15672. There are no application containers, networks beyond Compose defaults, or production Compose profile. Start/stop local dependencies with `docker compose up -d postgres rabbitmq` and `docker compose down`; `down -v` would delete persisted local data and is not needed for normal use. Apps run directly on host.

## 15. Environment Configuration

Names below are sourced from `.env.example`, frontend example, and configuration reads. Required means needed for the corresponding capability; defaults may apply.

| Variable | Service | Purpose | Required |
|---|---|---|---|
| `DATABASE_URL` | Main DB services | Main Prisma connection | Yes |
| `BILLING_DATABASE_URL` | Billing | Billing Prisma connection | Yes |
| `JWT_SECRET` | User/auth consumers | JWT signing/verification | Yes; replace dev value |
| `JWT_EXPIRES_IN` | User service | Token lifetime | Optional default in code |
| `USER_SERVICE_PORT` | User | HTTP port (3001) | No |
| `PROJECT_MANAGER_PORT` | Project Manager | HTTP port (3002) | No |
| `AI_GENERATION_PORT` | AI | HTTP port (3003) | No |
| `BILLING_SERVICE_PORT` | Billing | HTTP port (3004) | No |
| `CORS_ORIGINS` | User | Allowed origins | No |
| `RABBITMQ_URL` | Messaging | AMQP connection | No, localhost default |
| `RABBITMQ_CONSUMER_ENABLED` | Consumers | Enables subscriptions | No; defaults false |
| `WORKSPACES_ROOT` | Project Manager/AI | Project workspace root | Required for project flows |
| `STARTER_TEMPLATE_PATH` | Project Manager | Template copied on create | No default in example |
| `GAPCODE_BIN` | AI | Executable name/path | Required for generation; defaults `gapcode` |
| `GAPCODE_TIMEOUT_MS` | AI | Execution timeout | Optional |
| `AI_PROVIDER`, `AI_MODEL` | AI/Billing usage | Usage attribution metadata | Optional |
| `PREVIEW_BASE_URL` | Project Manager | Browser-reachable preview host | Required for usable preview |
| `PREVIEW_PORT_START`, `PREVIEW_PORT_END` | Project Manager | Preview port allocation range | Optional defaults |
| `BILLING_SERVICE_URL` | Project Manager | Eligibility HTTP target | No (localhost default) |
| `BILLING_REQUEST_TIMEOUT_MS` | Project Manager | Billing call timeout | Optional |
| `BILLING_PUBLIC_URL` | Billing | Public callback URL registered with payment provider | Required for paid checkout |
| `BILLING_RETURN_URL` | Billing | Frontend URL after provider callback | Defaults to local dashboard; set to HTTPS frontend URL in production |
| `ZARINPAL_MERCHANT_ID`, `ZARINPAL_SANDBOX` | Billing | Provider credentials and sandbox selection | Merchant ID required for paid checkout; use production secret storage |
| `ADMIN_EMAIL` | Admin seed | Email for `npm run db:seed:admin` | Required to run seed |
| `ADMIN_PASSWORD` | Admin seed | Initial password for a newly created admin | Required to run seed; 8+ characters |
| `USER_SERVICE_URL`, `PROJECT_MANAGER_URL`, `AI_GENERATION_URL` | Next.js | Rewrite targets | No; localhost defaults |
| `NODE_ENV` | All | Runtime environment | Optional |

Never put real secrets in documentation; `.env` is intentionally not reproduced.

## 16. API Documentation

All Nest routes carry `/api` prefix. Protected routes require `Authorization: Bearer <JWT>` unless stated. Responses are service-returned JSON; exact shapes are typed in frontend API layer or DTO/service code. Swagger: `GET /api/docs` on each service.

### User Service (public auth)

| Method and URL | Auth | Purpose / body | Typical result/errors |
|---|---|---|---|
| `POST /api/auth/register` | No | `{email,password}` | 201 token/profile; 409 duplicate; 400 validation |
| `POST /api/auth/login` | No | `{email,password}` | 200 token/profile; 401 invalid credentials |
| `GET /api/auth/me` | Yes | Current identity | Safe profile including role; 401 |
| `PATCH /api/users/:userId/role` | ADMIN | `{role: "ADMIN"|"USER"}` | Safe profile; 400 invalid UUID/role; 401 missing/invalid token; 403 insufficient role/self-change; 404 user missing |
| `GET /api/health` | No | Liveness | status/service/timestamp |

### Project Manager

| Method and URL | Auth | Purpose / input |
|---|---|---|
| `GET /api/projects/templates` | Yes (controller guard applies) | List available templates |
| `POST /api/projects` | Yes | Create project; DTO `name`, optional `templateId` |
| `GET /api/projects` | Yes | List caller's projects |
| `GET /api/projects/:projectId` | Yes | Owned project details; UUID path |
| `DELETE /api/projects/:projectId` | Yes | Delete owned project |
| `POST /api/projects/:projectId/generations` | Yes | `{prompt}`; enqueue generation |
| `GET /api/projects/:projectId/download` | Yes | ZIP archive |
| `POST /api/projects/:projectId/build` | Yes | Install/build project |
| `POST /api/projects/:projectId/start` | Yes | Start preview process |
| `POST /api/projects/:projectId/stop` | Yes | Stop preview |
| `POST /api/projects/:projectId/restart` | Yes | Restart preview |
| `GET /api/projects/:projectId/preview` | Yes | Preview state/URL |
| `GET /api/projects/:projectId/runtime` | Yes | Runtime state |
| `GET /api/projects/:projectId/logs` | Yes | Build/install/runtime logs |
| `GET /api/health` | No | Liveness |

### AI Generation Service

| Method and URL | Auth | Purpose / input |
|---|---|---|
| `GET /api/generations?projectId=&skip=&take=` | Yes | List caller's jobs, bounded pagination |
| `GET /api/generations/:generationId` | Yes | Get caller-owned UUID job |
| `GET /api/health` | No | Liveness |

### Billing Service

The wallet controller is JWT guarded; admin adjustment also requires the JWT `ADMIN` role through shared `RolesGuard`.

| Method and URL | Auth | Purpose / input |
|---|---|---|
| `GET /api/wallet/me` | Yes | Current wallet/balance |
| `GET /api/wallet/me/summary` | Yes | Balance plus purchased, consumed, and free credit totals from the ledger |
| `GET /api/wallet/me/transactions?page=&pageSize=` | Yes | Paginated ledger |
| `GET /api/packages` | Yes | Active packages available to users |
| `POST /api/packages/:packageId/purchase` | Yes | Claim free package or create paid checkout; requires `Idempotency-Key` header |
| `GET /api/payments/me/:paymentId` | Yes | Retrieve authenticated user's verified payment status |
| `GET /api/payments/callback/:provider` | Provider callback | Verifies callback server-side then redirects to `BILLING_RETURN_URL` with payment ID |
| `POST /api/wallet/admin/adjust` | JWT + ADMIN role | DTO `{userId, amount, reason}` |
| `GET /api/health` | No | Liveness |

`front/lib/api.ts` calls generation list without pagination parameters by default and project/billing endpoints through the corresponding Next rewrite. The dashboard's Buy Credits section loads active packages, ledger summary and paginated transactions. Payment return query values are used only to locate a payment; the frontend fetches the authenticated payment record and trusts its backend status. Internal HTTP endpoint for billing eligibility is called by Project Manager; it is not exposed as a frontend API and is determined by the billing controller implementation.

## 17. Error Handling and Logging

Nest standard exceptions handle HTTP failures; DTO validation returns framework validation errors. Auth guard rejects invalid/missing tokens. Frontend converts non-2xx bodies into `ApiError`, clears stale tokens on 401, and redirects to login. Services use Nest `Logger` for event lifecycle. RabbitMQ handler errors are logged and nacked without requeue, so failed messages may be dropped absent broker DLX configuration. Generation/build services persist stdout/stderr and status for inspection. No structured logging, request correlation middleware, tracing, or metrics configuration was found; event envelope includes correlationId but end-to-end propagation is not established by the inspected paths.

## 18. Testing

Vitest is used with root unit/E2E configs; billing unit tests cover payment callback verification, idempotency, concurrent settlement claims, duplicate free claims, package snapshot crediting, wallet debit guards, and role allow/deny. `npm test` runs only the user auth service unit spec; `npm run test:e2e` runs `vitest.config.e2e.ts`. There is no complete live-provider/database concurrency suite or frontend test harness. Billing event processing nacks failed messages without requeue and has no configured DLQ; failed usage events can remain uncharged even though the transaction itself rolls back. Scripts: `npm run typecheck`, `npm test`, `npm run test:e2e`.

## 19. Build, Run and Development Guide

Prerequisites stated in README: Node.js 20+, npm, Docker Compose; GapCode must be installed/authenticated for generation. From repository root: copy `.env.example` to `.env`, install dependencies, start Postgres/RabbitMQ, generate Prisma clients, and apply migrations. Commands:

```bash
npm install
docker compose up -d postgres rabbitmq
npm run db:generate
npm run db:migrate:deploy
npm run db:migrate:billing:deploy
npm run start:all
```

`start:all` starts the four backend apps in watch mode. To run individually use `npm run start:user-service:dev`, `start:project-manager:dev`, `start:ai-generation:dev`, `start:billing-service:dev`. Frontend: `cd front`, copy `.env.example` to `.env.local`, `npm install`, `npm run dev`. Build backend with `npm run build`; build frontend with `cd front && npm run build`. Migration development commands are `npm run db:migrate` and `npm run db:migrate:billing`; apply committed main-schema migrations with `npm run db:migrate:deploy`. Regenerate clients with `npm run db:generate`.

## 20. Deployment Architecture

Only local dependency infrastructure is checked in. No app Dockerfiles, Kubernetes manifests, CI deployment pipelines, production reverse proxy, or cloud target are present. `npm run build` compiles the four Nest applications; Next has its own `build` script. Production process management, secret injection, isolated/untrusted preview execution, database separation/backups, and broker retry/DLQ operations are not specified by repository configuration.

## 21. Architectural Decisions and Design Patterns

Implemented patterns include Nest modular applications and dependency injection; service separation by user/project/generation/billing domains; event-driven asynchronous generation lifecycle; synchronous HTTP billing eligibility; shared event contracts and event bus; ownership checks at project service boundaries; Prisma ORM data access; Next rewrite proxy routing. The system is operationally a multi-service architecture, although all services share a repository and (by default) a PostgreSQL server. CQRS is not established: no distinct read/write models or command/query bus were found. There is no standalone gateway or service-discovery mechanism.

## 22. Current Limitations and Technical Debt

Verified: root legacy Nest app exists but root build targets only four apps; event consumers are opt-in and generation flow depends on enabling them; RabbitMQ rejects failed messages without a configured retry/DLQ; generated project preview launches npm lifecycle code on the host; Compose is development-only; frontend Next config ignores build type errors; root unit test script selects only one test file; schemas share one default database despite separate ownership models; billing/user ownership references are scalar IDs across schemas, not relational FKs. `.env.example` includes development credentials and secret placeholder which must not be used in production. No app-level container or production deployment configuration is present.

Potential risks: synchronous billing eligibility creates availability coupling; a single RabbitMQ queue bound to all routing keys receives all events and filters in application code; generated projects can consume host resources. These are architectural implications, not claims of observed production incidents.

## 23. Glossary

- **Project Manager**: service managing project metadata, ownership, workspaces, build/preview, and generation requests.
- **Generation job**: persisted record tracking a prompt execution from queued through completed/failed.
- **GapCode**: external executable invoked by AI Generation to generate/edit project files.
- **Preview runtime**: local npm development process started for a project workspace.
- **Event envelope**: shared RabbitMQ wrapper containing ID, type, timestamp, correlation ID, and payload.
- **Wallet**: per-user billing balance backed by credit transaction ledger.
- **Signup bonus**: initial wallet entry created in response to user-created event.
- **Settlement**: billing operation that turns generation usage into a ledger charge.
- **Next rewrite**: Next.js server-side path forwarding from `/backend/*` to separate Nest service URLs.
