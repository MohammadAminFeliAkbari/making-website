# AI Website Builder

An AI assisted website building application with a Next.js web interface and four NestJS services. Users can register, create projects from repository templates, request code generation through the GapCode CLI, inspect project state, run local previews, download project archives, and manage wallet credits and package payments.

The repository is intended for developers running or extending the application. It contains the backend monorepo, the frontend, starter templates, database schemas and migrations, and architecture notes. The project is still evolving; see [Known limitations and roadmap](#known-limitations-and-roadmap).

## Contents

- [Features](#features)
- [Screenshots and demo](#screenshots-and-demo)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Running the application](#running-the-application)
- [API](#api)
- [Database](#database)
- [Testing and code quality](#testing-and-code-quality)
- [Deployment](#deployment)
- [Security](#security)
- [Known limitations and roadmap](#known-limitations-and-roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Author and contact](#author-and-contact)

## Features

- **Accounts and roles:** email/password registration and login, JWT bearer authentication, profile lookup, and administrator role management. Passwords are hashed with bcryptjs.
- **Template based projects:** list available templates, create a user-owned project by copying a template into a workspace, list/read/delete owned projects, and download a project as an archive.
- **Asynchronous code generation:** project prompts are checked against Billing eligibility and queued through RabbitMQ. AI Generation runs GapCode in the project workspace and records job status and output. Project Manager reacts to completion and attempts to build and start a preview.
- **Project build and local preview:** install project dependencies and run the project's development script; start, stop, and restart its process; inspect preview URL, runtime state, and logs.
- **Wallet and credit ledger:** inspect wallet balance and transactions, make administrator adjustments, and settle reported generation usage with idempotent billing records.
- **Credit packages and payments:** administrators manage packages; users list and purchase active packages, view purchase/payment history, and use the Zarinpal checkout integration when configured. Free package purchases can be credited without paid checkout.
- **Admin tools:** role changes, user lookup, wallet adjustments, package management, and payment listing are exposed by service APIs and parts of the frontend.
- **Service API documentation:** each NestJS service exposes a generated Swagger UI at `/api/docs`.

## Screenshots and demo

### Application screenshots

| Home page | Login |
|---|---|
| ![AI Website Builder home page](docs/screenshots/home-page.png) | ![Login page](docs/screenshots/login-page.png) |

| Project dashboard | Before sending a prompt |
|---|---|
| ![Project dashboard](docs/screenshots/dashboard.png) | ![Prompt before submission](docs/screenshots/before-send-prompt-to-Ai.png) |

| Prompt after submission |
|---|
| ![Prompt after submission](docs/screenshots/after-send-prompt-to-Ai.png) |

## Technology stack

| Area | Technology | Role |
|---|---|---|
| Frontend | Next.js 16, React 19, TypeScript | App Router UI and server-side rewrites to backend services |
| Backend | NestJS 12, TypeScript | User, project, generation, and billing HTTP services |
| Database | PostgreSQL 16, Prisma 6 | Relational persistence with a main schema and an isolated Billing schema/client |
| Authentication | JWT (`@nestjs/jwt`), bcryptjs | Bearer tokens and password hashing |
| Messaging | RabbitMQ 3.13, amqplib | Durable topic exchange for generation and lifecycle events |
| Validation and API docs | class-validator, class-transformer, Swagger | DTO validation and generated OpenAPI documentation |
| Infrastructure | Docker Compose | Local PostgreSQL and RabbitMQ; application processes run on the host |
| Testing | Vitest, Nest testing utilities, Supertest | Unit/service and end-to-end tests configured in the backend |
| External services | GapCode CLI; Zarinpal | AI code generation and optional paid checkout |

The frontend package does not include a test runner. There are no application Dockerfiles or production orchestration manifests in this repository.

## Architecture

The backend is a NestJS monorepo with independently started services. The frontend is a separate Next.js application. Next.js rewrites `/backend/...` requests to the appropriate service; it is not a standalone API Gateway. Services use the main Prisma schema for users, projects, and generation jobs. Billing uses its own Prisma schema and generated client. The supplied Compose file configures both schemas to use the same local PostgreSQL instance by default.

```mermaid
flowchart LR
  Browser --> Frontend[Next.js frontend :3000]
  Frontend --> User[User Service :3001]
  Frontend --> Projects[Project Manager :3002]
  Frontend --> Generation[AI Generation :3003]
  Frontend --> Billing[Billing Service :3004]
  User --> MainDB[(PostgreSQL)]
  Projects --> MainDB
  Generation --> MainDB
  Billing --> BillingDB[(Billing Prisma schema)]
  Projects -->|HTTP eligibility check| Billing
  Projects -->|generation.requested event| RabbitMQ[(RabbitMQ)]
  RabbitMQ --> Generation
  Generation -->|completion and usage events| RabbitMQ
  RabbitMQ --> Projects
  RabbitMQ --> Billing
  Generation --> GapCode[GapCode CLI]
  Projects --> Workspace[(Project workspaces)]
  Generation --> Workspace
```

### Service responsibilities and flow

1. **User Service** registers/logs users, verifies credentials, issues JWTs, and provides authenticated profile and admin user operations.
2. **Project Manager** owns project metadata and generation job requests. It copies templates into workspaces, checks Billing synchronously before generation requests, publishes generation requests, and manages builds and preview processes.
3. **AI Generation** consumes generation requests, invokes GapCode in the requested workspace, updates generation records, and publishes generation lifecycle and usage events.
4. **Billing Service** owns wallets, ledger entries, usage settlement, packages, and payments. Its own Prisma schema does not define a relational User relation across service boundaries.
5. **RabbitMQ** uses a durable topic exchange named `website-builder.events`. Consumers are enabled only when `RABBITMQ_CONSUMER_ENABLED=true`. The event bus acknowledges successful handlers and rejects failed messages without requeue; no general retry or dead-letter policy is configured in the code.

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant PM as Project Manager
  participant Bill as Billing
  participant MQ as RabbitMQ
  participant AI as AI Generation
  participant Gap as GapCode
  UI->>PM: POST project generation prompt
  PM->>Bill: Check wallet eligibility (HTTP)
  Bill-->>PM: Eligibility result
  PM->>MQ: Publish generation.requested
  MQ->>AI: Deliver event
  AI->>Gap: Run against project workspace
  AI->>MQ: Publish completion / usage events
  MQ->>PM: Update project and start build on success
  MQ->>Bill: Settle reported usage
  UI->>AI: Poll generation status
```

## Repository structure

```text
.
├── apps/
│   ├── user-service/          # Authentication, users, health endpoint
│   ├── project-manager/       # Projects, workspaces, generation requests, previews
│   ├── ai-generation/         # GapCode execution and generation status
│   └── billing-service/       # Wallets, packages, payments and settlement
├── front/                     # Next.js App Router frontend
├── libs/
│   ├── auth/                  # Shared JWT guards, roles and current-user helpers
│   ├── common/                # Shared event contracts
│   ├── database/              # Main Prisma service/module
│   └── messaging/             # RabbitMQ event bus
├── prisma/                    # Main schema, migrations and admin seed
├── apps/billing-service/prisma/# Billing schema and its migrations
├── templates/                 # sample-fronted and E-commerce starter projects
├── workspaces/                # Local generated/copied project workspaces
├── docs/architecture/         # Architecture and workflow notes
├── test/                      # Root end-to-end test
├── docker-compose.yml         # PostgreSQL and RabbitMQ only
├── nest-cli.json              # Nest monorepo app configuration
└── package.json               # Backend scripts and dependencies
```

The root `src/` directory contains a legacy Nest application and is not one of the four applications selected by the root build script. The root build script builds the four services under `apps/`.

## Prerequisites

- Node.js 20 or newer and npm. The repository does not pin an exact Node.js version in an `.nvmrc` or `engines` field.
- Docker Engine with the Docker Compose plugin, or externally managed PostgreSQL 16 and RabbitMQ 3.13 services.
- GapCode CLI installed, authenticated, and available on `PATH` for AI generation. Set `GAPCODE_BIN` if its executable is named or located differently.
- Network access from Billing to Zarinpal only when paid checkout is enabled.

## Local setup

From the repository root:

```bash
git clone <repository-url>
cd main-backend
cp .env.example .env
npm install
docker compose up -d postgres rabbitmq
npm run db:generate
npm run db:generate:billing
npm run db:migrate:deploy
npm run db:migrate:billing:deploy
```

Edit `.env` for your local environment. In particular, configure a private `JWT_SECRET`; set database URLs to match the Compose ports; and set GapCode settings if using generation. The Compose PostgreSQL service maps host port `5000` to container port `5432`. Its example credentials are for local development only.

The frontend uses its own environment file and package install:

```bash
cd front
cp .env.example .env.local
npm install
```

The default frontend rewrite targets are `http://localhost:3001` through `:3004`. Change the corresponding URL variables in `front/.env.local` if the backend services use different addresses.

Optionally create/promote an administrator after setting `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the root environment:

```bash
cd ..
npm run db:seed:admin
```

The seed script requires both values and refuses passwords shorter than 12 characters. It creates the user when absent or promotes the matching account to `ADMIN`.

## Environment variables

Root services load `.env` through Nest configuration. Defaults below are the defaults visible in source or the committed example. Values in `.env.example` are development examples, not production credentials.

| Variable | Description | Required | Default |
|---|---|---:|---|
| `DATABASE_URL` | PostgreSQL URL for the main Prisma schema | Yes | None; example points to local Compose port `5000` |
| `BILLING_DATABASE_URL` | PostgreSQL URL for Billing Prisma schema | Yes | None; example uses same local database |
| `JWT_SECRET` | Secret used to sign/verify access tokens | Yes | None |
| `JWT_EXPIRES_IN` | JWT lifetime | No | `1h` |
| `USER_SERVICE_PORT` | User Service listen port | No | `3001` |
| `PROJECT_MANAGER_PORT` | Project Manager listen port | No | `3002` |
| `AI_GENERATION_PORT` | AI Generation listen port | No | `3003` |
| `BILLING_SERVICE_PORT` | Billing listen port | No | `3004` |
| `CORS_ORIGINS` | Comma-separated allowed origins for User Service | No | `http://localhost:5173` in code (example sets same) |
| `RABBITMQ_URL` | AMQP connection URL | No | `amqp://localhost:5672` |
| `RABBITMQ_CONSUMER_ENABLED` | Enables event consumers when exactly `true` | No | `false` in code; `.env.example` sets `true` |
| `WORKSPACES_ROOT` | Root directory for project workspaces | No | `<cwd>/workspaces` |
| `TEMPLATES_ROOT` | Template directory scanned by Project Manager | No | `<cwd>/templates` |
| `STARTER_TEMPLATE_PATH` | Documented sample template path in `.env.example`; runtime selection uses template IDs from the templates directory | No | Example: `./templates/sample-fronted` |
| `PREVIEW_BASE_URL` | Host base included in generated preview URLs | No | `http://localhost` |
| `PREVIEW_PORT_START` | First port considered for previews | No | `4100` |
| `PREVIEW_PORT_END` | Last port considered for previews | No | `4199` |
| `BILLING_SERVICE_URL` | Billing URL used by Project Manager and frontend rewrite | No | `http://localhost:3004` |
| `BILLING_PUBLIC_URL` | Public base URL used in payment provider callbacks | Required for paid checkout | None |
| `BILLING_RETURN_URL` | Browser return destination after provider callback | No | `http://localhost:3000/dashboard` |
| `BILLING_REQUEST_TIMEOUT_MS` | Project Manager timeout for Billing eligibility request | No | `5000` |
| `ZARINPAL_MERCHANT_ID` | Zarinpal merchant identifier; empty disables paid checkout | No | Empty |
| `ZARINPAL_SANDBOX` | Enables Zarinpal sandbox behavior when `true` | No | `false` |
| `GAPCODE_BIN` | GapCode executable | No | `gapcode` |
| `GAPCODE_TIMEOUT_MS` | Maximum GapCode process duration | No | `600000` |
| `GAPCODE_MAX_OUTPUT_CHARS` | Maximum captured CLI output size | No | `200000` |
| `AI_PROVIDER` | Provider label stored with usage data | No | `gapcode` |
| `AI_MODEL` | Model label stored with usage data | No | `unknown` |
| `ADMIN_EMAIL` | Account email used by admin seed script | Only for seeding | None |
| `ADMIN_PASSWORD` | Account password used by admin seed script | Only for seeding | None |
| `NODE_ENV` | Runtime environment marker | No | No explicit application default |

The frontend `.env.local` supports `USER_SERVICE_URL`, `PROJECT_MANAGER_URL`, `AI_GENERATION_URL`, and `BILLING_SERVICE_URL`, each defaulting in `next.config.ts` to the corresponding localhost service URL on ports `3001`–`3004`.

## Running the application

### Development

Start the backend services from the root (either use four terminals or the combined script):

```bash
npm run start:user-service:dev
npm run start:project-manager:dev
npm run start:ai-generation:dev
npm run start:billing-service:dev
```

Alternatively:

```bash
npm run start:all
```

Start the frontend in another terminal:

```bash
cd front
npm run dev
```

Open `http://localhost:3000`. To process generation and billing events, RabbitMQ must be running and `RABBITMQ_CONSUMER_ENABLED=true` must be set for the services. Generation additionally requires a working GapCode installation. Project Manager preview commands run generated project scripts directly on the host and require Node/npm.

### Production build and start

Build the four backend apps and the frontend:

```bash
npm run build
cd front
npm run build
```

Apply committed migrations in each schema using `npm run db:migrate:deploy` and `npm run db:migrate:billing:deploy` from the root. Start the compiled backend apps with the production Nest commands (for example `npm run start:user-service` and the matching `start:project-manager`, `start:ai-generation`, and `start:billing-service` scripts). Start the frontend with `npm run start` from `front/` after its build.

The root build's `prebuild` generates both Prisma clients. The Billing start scripts also run Billing client generation through their `prestart` hooks.

### Docker Compose

Compose supports local infrastructure only:

```bash
docker compose up -d postgres rabbitmq
docker compose ps
docker compose down
```

`docker compose down` preserves named volumes. Do not use `down -v` if you need to retain local database or broker data. The frontend and backend are not containerized by the supplied Compose configuration.

## API

All backend services use the `/api` global prefix. Swagger UI is available at `http://localhost:<service-port>/api/docs` on each service. Authenticated endpoints accept `Authorization: Bearer <token>`. Request DTO validation uses a global Nest `ValidationPipe` with transformation and unknown-property stripping.

| Service | Base URL | Main endpoints |
|---|---|---|
| User | `http://localhost:3001/api` | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`; admin `GET /users/admin/lookup?email=...`, `PATCH /users/:userId/role` |
| Project Manager | `http://localhost:3002/api` | `GET /projects/templates`, `POST /projects`, `GET /projects`, `GET/DELETE /projects/:projectId`, `POST /projects/:projectId/generations`, `GET /projects/:projectId/download`; build/runtime routes below |
| AI Generation | `http://localhost:3003/api` | `GET /generations?projectId=&skip=&take=`, `GET /generations/:generationId` |
| Billing | `http://localhost:3004/api` | wallet, packages, payment, and internal eligibility routes below |

### Authentication examples

Register (email is normalized by the service; password minimum is eight characters):

```bash
curl -X POST http://localhost:3001/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"person@example.com","password":"a-long-password"}'
```

Login:

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"person@example.com","password":"a-long-password"}'
```

Both return an access token and safe user data; registration returns `201`, login `200`. Duplicate registration returns `409`; invalid login returns `401`. Authenticated requests use that token:

```bash
curl http://localhost:3001/api/auth/me \
  -H 'Authorization: Bearer <accessToken>'
```

### Projects and generation

Project routes require authentication and enforce ownership for project operations. `POST /projects` accepts the create-project DTO (`name` and template identifier); `POST /projects/:projectId/generations` accepts `{ "prompt": "..." }`. The service returns a generation job record after eligibility and queueing. AI Generation list supports optional `projectId`, `skip` (default `0`) and `take` (default `20`, capped at `100`).

Project Manager preview/runtime routes, all authenticated and ownership checked:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/projects/:projectId/build` | Install dependencies and build/start preview workflow |
| `POST` | `/projects/:projectId/start` | Start project runtime |
| `POST` | `/projects/:projectId/stop` | Stop project runtime |
| `POST` | `/projects/:projectId/restart` | Restart project runtime |
| `GET` | `/projects/:projectId/preview` | Preview address/status |
| `GET` | `/projects/:projectId/runtime` | Runtime state |
| `GET` | `/projects/:projectId/logs` | Captured runtime/build logs |

Project downloads stream an archive from `GET /projects/:projectId/download`.

### Billing

- Authenticated wallet routes: `GET /wallet/me`, `GET /wallet/me/summary`, `GET /wallet/me/transactions?page=1&pageSize=20`, and admin-only `POST /wallet/admin/adjust` with `{ "userId": "<uuid>", "amount": 10, "reason": "..." }`.
- Authenticated package routes: `GET /packages`, `GET /packages/me/purchases`, `POST /packages/:packageId/purchase` (send `Idempotency-Key`), and admin package create/list/detail/update/deactivate/status routes.
- Authenticated payments: `POST /payments/checkout`, `GET /payments/me`, and `GET /payments/me/:paymentId`. Admins can use `GET /payments/admin`; Zarinpal returns through `GET /payments/callback/:provider`.
- Project Manager calls `POST /internal/billing/check-eligibility` synchronously before queuing generation.

The package controller applies JWT and role guards at controller level; user-facing routes override the role metadata for `USER` and `ADMIN`. See Swagger for exact DTO fields and response schemas. Error responses follow Nest HTTP exceptions (including validation, authentication, authorization, conflict, and not-found errors); exact error bodies depend on the failing route.

## Database

PostgreSQL is managed through Prisma. Main and Billing schemas have separate migration histories and generated clients. In the supplied local configuration they point to the same database, not separate PostgreSQL servers.

### Main schema

| Entity | Purpose and relationships |
|---|---|
| `User` | Unique email, password hash, role and timestamps; project ownership is represented through `ProjectUser` rather than a database relation to `Project`. |
| `Project` | Project name/folder, status, build/runtime state and logs; has an optional one-to-one `ProjectUser` owner record. |
| `ProjectUser` | Unique `projectId` ownership row; cascades when its project is deleted and indexes `userId`. |
| `GenerationJob` | Prompt, user/project IDs, status, CLI output and timing; indexed by user/date and project/status. IDs are service references, not cross-schema foreign keys. |

### Billing schema

`Wallet` is unique per user. `CreditTransaction` stores ledger entries with a unique idempotency key and indexes for user/date and generation. `AIUsage` stores reported tokens, cost, pricing version, charge and settlement status; `generationId` is unique. `ModelPricing` versions provider/model pricing. `CreditPackage` owns optional related `Payment` rows; payments snapshot package name, amount, currency and credit amount and use uniqueness constraints for user idempotency and provider references.

```mermaid
erDiagram
  Project ||--o| ProjectUser : owned_by
  User ||--o{ ProjectUser : owns
  User ||--o{ GenerationJob : requests
  Project ||--o{ GenerationJob : has
  Wallet ||--o{ CreditTransaction : ledger
  CreditPackage o|--o{ Payment : purchased_as
  User ||--o{ Payment : pays
```

The ER diagram includes logical ID references to users/projects. Billing does not create cross-schema foreign keys to those service-owned records.

Generate clients and apply migrations:

```bash
npm run db:generate
npm run db:generate:billing
npm run db:migrate       # main schema, development workflow
npm run db:migrate:billing
npm run db:migrate:deploy
npm run db:migrate:billing:deploy
```

## Testing and code quality

Backend test scripts use Vitest. The default `npm test` script runs the User Service auth unit test; the e2e script runs tests configured by `vitest.config.e2e.ts`.

```bash
npm test
npm run test:e2e
npm run typecheck
npm run build
npm run format
```

`format` writes Prettier formatting to `apps/**/*.ts` and `libs/**/*.ts`. The frontend has typecheck and build scripts but no configured test runner:

```bash
cd front
npm run typecheck
npm run build
```

## Deployment

The repository does not define a production deployment platform or application container images. A deployment therefore needs to provide PostgreSQL, RabbitMQ, Node.js runtimes for the backend and frontend, and a GapCode installation where generation is enabled. Configure secrets and service URLs per environment, apply both migration sets, build the backend and frontend, and start each service using the production commands above.

For deployment, use managed/secured database and broker credentials, a high-entropy JWT secret, and a public `BILLING_PUBLIC_URL` that can receive Zarinpal callbacks when paid checkout is enabled. Local preview execution launches generated project npm scripts directly on the backend host; it is intended for trusted local projects and is not an isolation boundary for untrusted workloads.

## Security

- Passwords are stored as bcryptjs hashes; API responses expose safe user profiles rather than password hashes.
- JWT bearer guards protect account, project, generation, wallet, payment, and user operations as implemented. Role guards restrict admin operations, and Project Manager checks ownership for project actions.
- Nest global validation transforms inputs and strips unknown properties. UUID path values use `ParseUUIDPipe` on relevant routes.
- User Service configures credentialed CORS from `CORS_ORIGINS`; this CORS configuration is not applied globally to every backend service.
- Secrets are read from environment variables. `.env.example` contains development placeholders; do not reuse its database credentials or JWT placeholder in production.
- Wallet adjustments and payment/package purchase flows use transactional/idempotency protections in Billing.

There is no rate limiter configured in the inspected source. RabbitMQ failed messages are rejected without requeue and no general DLQ/retry configuration is present. The internal Billing eligibility endpoint has no JWT guard in its controller and should be protected at the network boundary when deployed.

## Known limitations and roadmap

### Implemented

The implemented scope is listed under [Features](#features): service APIs, frontend, RabbitMQ generation flow, local project preview lifecycle, wallet/ledger, package and payment flow, and Zarinpal integration code.

### Operational limitations / incomplete areas

- AI generation requires an external GapCode executable and usable credentials; it is not bundled.
- Preview build/runtime executes workspace npm scripts directly on the backend host. The code does not provide container isolation for generated projects.
- The example Compose stack runs only PostgreSQL and RabbitMQ. Backend/frontend deployment manifests and production Dockerfiles are absent.
- RabbitMQ consumer retry and dead-letter handling are not configured.
- There is no frontend test framework in the package configuration.
- Some environment example entries such as `STARTER_TEMPLATE_PATH` are not read by the current template selection implementation, which scans the configured templates root.

### Planned

No formal roadmap or issue tracker plan was present in the repository. Production isolation for previews, resilient message retry/DLQ handling, and a frontend test suite are reasonable future work, not implemented features.

## Contributing

Contributions should preserve the existing service boundaries and patterns. Before opening a change, identify the owning service, use its existing DTO/controller/service structure, add or update tests for behavior, and document configuration changes. Keep secrets and local environment files out of commits. No separate `CONTRIBUTING.md` or contribution automation was found.

## License

No license file or license declaration was found. The project currently has no specified license.

## Author and contact

No maintainer contact or author information was verifiable from the repository. Use the repository hosting project's issue tracker or contact channel if one is configured there.
