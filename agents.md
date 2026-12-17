# AGENTS.md — Project Architecture & Development Rules

This file defines the mandatory architecture, coding standards, and development rules for this repository.

You are working on an existing AI Website Builder project.

Your responsibility is to extend the existing system while preserving its architecture, conventions, service boundaries, and established implementation patterns.

You MUST understand the existing codebase before implementing any feature.

---

# 1. Project Context

This project is an AI-assisted Website Builder.

Users can:
- Register and authenticate.
- Create website projects from templates.
- Submit prompts for AI-powered code generation.
- Monitor generation jobs.
- Preview generated websites.
- Build and download projects.
- Manage wallet credits and transactions.

The project uses a microservices-oriented architecture.

## Main Technologies

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 |
| UI | React 19 |
| Language | TypeScript |
| Backend | NestJS 12 |
| Database | PostgreSQL 16 |
| ORM | Prisma 6 |
| Message Broker | RabbitMQ 3.13 |
| Messaging Client | amqplib |
| Authentication | JWT |
| Password Hashing | bcryptjs |
| Validation | class-validator |
| API Documentation | Swagger |
| Testing | Vitest, Supertest |
| Infrastructure | Docker Compose |

Always inspect the actual dependencies and configuration before introducing a new library.

Do not replace existing technologies without explicit authorization.

---

# 2. Existing Repository Architecture

The repository is organized as follows:

```text
project-root/
│
├── apps/
│   ├── user-service/
│   ├── project-manager/
│   ├── ai-generation/
│   └── billing-service/
│
├── libs/
│   ├── auth/
│   ├── common/
│   ├── database/
│   └── messaging/
│
├── prisma/
│
├── front/
│   ├── app/
│   ├── components/
│   ├── lib/
│   └── ...
│
├── templates/
├── workspaces/
├── docs/
├── test/
│
├── src/
├── docker-compose.yml
├── nest-cli.json
├── package.json
├── H.md
└── AGENTS.md
```

The root repository is a NestJS monorepo.

The `front/` directory contains a separate Next.js application.

The root `src/` directory contains a legacy NestJS application. Do not assume it is one of the four active microservices. Inspect the build configuration before modifying it.

## Important Rule

Do not reorganize the repository or move existing applications unless explicitly requested.

New features must follow the existing directory structure.

---

# 3. Microservice Responsibilities

Every microservice has a clearly defined responsibility.

Never implement business logic in the wrong service just because it is easier.

## 3.1 User Service

Location:

```text
apps/user-service/
```

Responsibility:
- User registration.
- User authentication.
- Login and logout-related functionality where implemented.
- User profile.
- Password hashing.
- JWT generation.
- User lifecycle events.

User data belongs to this service.

Do not implement wallet, project generation, or project management business logic here.

## 3.2 Project Manager

Location:

```text
apps/project-manager/
```

Responsibility:
- Project creation.
- Project ownership.
- Project management.
- Template management.
- Workspace management.
- Generation request submission.
- Build management.
- Preview lifecycle.
- Project downloads.
- Project runtime and logs.

This service owns project metadata and generation job records in the main Prisma schema.

It communicates with Billing through synchronous HTTP when checking wallet eligibility.

It communicates with AI Generation through RabbitMQ events for asynchronous generation.

## 3.3 AI Generation Service

Location:

```text
apps/ai-generation/
```

Responsibility:
- AI generation execution.
- GapCode CLI integration.
- Generation job processing.
- Generation status management.
- Generation output and logs.
- Usage reporting.
- Generation lifecycle events.

This service consumes generation requests from RabbitMQ.

Do not move project ownership or wallet business logic into this service.

## 3.4 Billing Service

Location:

```text
apps/billing-service/
```

Responsibility:
- Wallet management.
- Credit transactions.
- Usage settlement.
- AI usage records.
- Model pricing.
- Admin wallet adjustments.

Billing owns its own Prisma schema and generated Prisma client.

Other services must not directly manipulate Billing database records.

Use its HTTP API or established messaging contracts.

---

# 4. Microservice Boundaries

These rules are mandatory.

1. Every service owns its business domain.
2. Avoid coupling services through internal database access.
3. Never import another microservice's internal service classes.
4. Do not directly access another service's Prisma models.
5. Use HTTP for operations that require an immediate response.
6. Use RabbitMQ for asynchronous communication and domain events.
7. Shared libraries must contain genuinely reusable functionality.
8. Avoid putting business-specific logic inside shared libraries.
9. Keep service-specific configurations inside the corresponding service.
10. Preserve the independence of microservices.

When a new feature requires another service's data, communicate through that service's API or an established event contract.

Do not introduce a distributed transaction unless explicitly required and architecturally designed.

---

# 5. Frontend Architecture

Location:

```text
front/
```

The frontend uses Next.js App Router, React, and TypeScript.

Important locations:

```text
front/
├── app/
├── components/
└── lib/
    └── api.ts
```

## Frontend Rules

- Use the existing App Router architecture.
- Follow existing component organization.
- Reuse existing UI components where appropriate.
- Use the centralized API client in `front/lib/api.ts`.
- Do not create unnecessary independent API clients.
- Follow existing authentication and token handling.
- Preserve existing sessionStorage token conventions.
- Follow existing error-handling patterns.
- Keep UI components separate from business/API logic where appropriate.
- Use TypeScript types for API requests and responses.
- Avoid duplicating API interfaces.

## API Communication

The frontend currently communicates with backend services through Next.js rewrites.

Existing paths:

```text
/backend/auth/*
/backend/projects/*
/backend/generations/*
/backend/billing/*
```

These are mapped to backend services through:

```text
front/next.config.ts
```

Important:

There is currently NO standalone API Gateway application.

Do not assume that a dedicated gateway exists.

If a gateway is introduced in a future task, first inspect its actual implementation and update this architecture documentation accordingly.

When adding a frontend feature:

1. Implement the necessary UI.
2. Add or update API methods in `front/lib/api.ts`.
3. Define request and response types.
4. Connect the UI to the API.
5. Handle loading, success, and error states.
6. Preserve authentication behavior.
7. Update routing or rewrite configuration only when necessary.

Never expose internal microservice URLs or credentials unnecessarily in browser code.

---

# 6. Backend Coding Standards

All backend applications use NestJS.

Follow the existing modular architecture:

```text
feature/
├── dto/
├── feature.controller.ts
├── feature.service.ts
└── feature.module.ts
```

The exact structure may differ between existing modules. Follow the closest established implementation.

## Controllers

Controllers should:
- Define HTTP endpoints.
- Receive and validate input through DTOs.
- Apply authentication and authorization guards.
- Delegate business logic to services.
- Return appropriate responses.

Avoid putting complex business logic in controllers.

## Services

Services should:
- Implement business logic.
- Communicate with the database.
- Coordinate external services.
- Publish or consume events when necessary.
- Handle domain-specific errors.

Keep methods focused and maintainable.

## DTOs

- Use class-validator.
- Use class-transformer where appropriate.
- Follow existing naming conventions.
- Validate all externally supplied data.
- Never trust frontend validation alone.

## Dependency Injection

Use NestJS dependency injection.

Do not manually instantiate services when they should be injected through Nest modules.

## Shared Libraries

Before implementing a shared utility, inspect:

```text
libs/
```

Reuse existing shared functionality instead of duplicating it.

---

# 7. Database Architecture

The project uses PostgreSQL and Prisma.

There are two Prisma schemas:

## Main Database Schema

Location:

```text
prisma/schema.prisma
```

Used by:
- User Service.
- Project Manager.
- AI Generation.

Contains the main application entities, including:
- User
- Project
- ProjectUser
- GenerationJob

## Billing Database Schema

Location:

```text
apps/billing-service/prisma/schema.prisma
```

Used by:
- Billing Service.

Contains:
- Wallet
- CreditTransaction
- AIUsage
- ModelPricing

The current default configuration uses one PostgreSQL server/database with logically separate Prisma schemas.

Do not assume separate PostgreSQL servers or independent database deployments.

## Database Rules

1. Always use Prisma.
2. Follow existing schema conventions.
3. Never manually modify generated Prisma clients.
4. Add migrations for schema changes.
5. Never delete existing data or migrations without explicit authorization.
6. Use transactions for operations that require atomicity.
7. Add indexes when justified by query patterns.
8. Preserve unique constraints and idempotency guarantees.
9. Never store sensitive credentials in source code.
10. Do not create cross-service Prisma relations casually.

## After Database Changes

Inspect the existing scripts before running commands.

Relevant existing commands include:

```bash
npm run db:generate
npm run db:migrate
npm run db:migrate:billing
```

Use the billing-specific migration command only for Billing schema changes.

Do not run destructive database reset commands unless explicitly authorized.

---

# 8. RabbitMQ and Event-Driven Architecture

RabbitMQ is the existing asynchronous communication mechanism.

Shared implementation:

```text
libs/messaging/
libs/common/src/contracts/
```

The existing event exchange is:

```text
website-builder.events
```

It uses a durable topic exchange.

## Existing Event Naming

Follow the existing conventions.

Examples:

```text
users.user.created.v1
ai.generation.requested.v1
ai.generation.usage.v1
generation.started
generation.completed
generation.failed
project.created
project.deleted
```

Inspect the actual event contracts before using or extending them.

Do not invent event names that conflict with existing conventions.

## Event Envelope

The shared event envelope contains:

```typescript
{
  eventId: string;
  eventType: string;
  occurredAt: string;
  correlationId: string;
  payload: unknown;
}
```

Always inspect the actual TypeScript contract before implementation.

## Producer Rules

When publishing events:

- Use the shared EventBusService.
- Follow existing event contracts.
- Use typed payloads.
- Preserve the event envelope.
- Avoid publishing unnecessary duplicate events.
- Use meaningful event names.

## Consumer Rules

When implementing consumers:

- Follow existing consumer structure.
- Validate event payloads.
- Handle processing errors.
- Log failures.
- Acknowledge successful messages.
- Follow the existing acknowledgment strategy.
- Consider idempotency for operations that may be delivered more than once.

Existing consumers are controlled by:

```env
RABBITMQ_CONSUMER_ENABLED=true
```

Do not silently change existing consumer behavior.

## Important

The existing event bus does not configure a general retry/DLQ policy.

Do not claim that failed events are automatically retried.

If a new feature requires retry or dead-letter behavior, design and implement it explicitly.

---

# 9. HTTP Communication Between Services

Use synchronous HTTP when a service needs an immediate result.

Example of existing architecture:

```text
Project Manager
      |
      | HTTP
      v
Billing Service
      |
      v
Eligibility Result
```

Use the existing NestJS HTTP client patterns and configuration.

Rules:

- Configure service URLs through environment variables.
- Never hardcode production URLs.
- Set reasonable timeouts.
- Handle unavailable services.
- Validate responses.
- Avoid circular dependencies.
- Keep internal APIs separate from frontend-facing APIs.

Do not use RabbitMQ for an operation that requires an immediate synchronous decision unless the architecture is explicitly redesigned.

---

# 10. Authentication and Security

Existing authentication uses:

- JWT.
- bcryptjs.
- Shared authentication library.
- JwtAuthGuard.
- CurrentUser helpers.

Shared authentication location:

```text
libs/auth/
```

Rules:

1. Reuse existing authentication infrastructure.
2. Do not implement a second JWT mechanism.
3. Do not duplicate JWT guards unnecessarily.
4. Use authenticated user identity from the established guard.
5. Verify resource ownership before accessing user-owned resources.
6. Never trust userId supplied by the frontend when the authenticated identity is available.
7. Never expose password hashes.
8. Never commit secrets or API keys.
9. Follow existing admin authorization patterns where applicable.

For protected frontend endpoints, preserve the current Bearer token mechanism.

---

# 11. API and Swagger Standards

Every NestJS application uses:

```text
/api
```

as its global API prefix.

Swagger is available through:

```text
/api/docs
```

on each service.

When adding an endpoint:

- Use the correct HTTP method.
- Use REST-oriented URL conventions.
- Define DTOs.
- Add appropriate Swagger decorators.
- Document request and response structures.
- Apply guards where required.
- Return consistent HTTP status codes.
- Handle errors properly.

Do not create duplicate endpoints across services without a clear reason.

---

# 12. Environment Variables and Configuration

Use environment variables for:

- Database URLs.
- JWT configuration.
- RabbitMQ connection.
- Service URLs.
- Ports.
- External executable paths.
- Timeouts.
- Runtime configuration.

Never hardcode credentials.

When adding a new environment variable:

1. Add it to the relevant environment example file.
2. Document its purpose.
3. Provide a safe default only when appropriate.
4. Update H.md.
5. Ensure the application handles missing configuration correctly.

Never copy real `.env` values into documentation or Git.

---

# 13. Testing Requirements

Every meaningful new feature should include appropriate tests.

Follow the existing Vitest and NestJS testing patterns.

Depending on the feature, add:

- Unit tests.
- Service tests.
- Controller tests.
- Integration tests.
- Event consumer/producer tests.
- Frontend tests when an existing suitable testing setup is available.

At minimum verify:

- Normal successful behavior.
- Invalid input.
- Unauthorized access.
- Resource ownership.
- Missing database records.
- External service failures.
- Event processing failures where applicable.

Do not claim that tests pass unless you actually ran them.

Do not introduce another testing framework without a clear reason.

---

# 14. Docker and Infrastructure

The current docker-compose configuration provides:

- PostgreSQL.
- RabbitMQ.

The backend applications and frontend run outside Docker in the current development workflow.

There are currently no application Dockerfiles or production deployment manifests documented in the repository.

When adding infrastructure:

- Inspect the existing Compose configuration.
- Reuse existing services and volumes.
- Avoid unnecessary infrastructure duplication.
- Preserve existing port mappings unless changes are required.
- Add health checks when appropriate.
- Never remove persistent volumes without authorization.

Do not assume production deployment infrastructure exists.

---

# 15. Feature Development Workflow

This section is mandatory.

Whenever the user requests a new feature, follow this workflow.

## Step 1: Understand the Existing System

Before coding:

1. Read this AGENTS.md.
2. Read H.md.
3. Inspect the relevant application.
4. Inspect similar existing features.
5. Identify the owning microservice.
6. Identify required database changes.
7. Identify frontend changes.
8. Identify required HTTP communication or RabbitMQ events.
9. Identify security and authorization requirements.

Do not start implementation before understanding the relevant existing architecture.

## Step 2: Plan the Implementation

Create a short implementation plan.

The plan should identify:

- Files to create.
- Files to modify.
- Owning service.
- API changes.
- Database changes.
- Events and consumers.
- Frontend changes.
- Tests.
- Configuration changes.

Keep the plan proportional to the feature.

Do not introduce unnecessary abstractions or new services.

## Step 3: Implement According to Existing Patterns

Implement the feature using the existing architecture.

Important:

- Reuse existing modules and providers.
- Reuse existing shared libraries.
- Reuse established API patterns.
- Reuse existing database access patterns.
- Follow existing event contracts.
- Preserve authentication and ownership rules.
- Keep changes scoped to the feature.

Do not refactor unrelated code.

## Step 4: Verify the Implementation

After implementation:

1. Run relevant tests.
2. Run TypeScript checks.
3. Run relevant build commands.
4. Check Prisma schema validity if modified.
5. Verify migrations.
6. Verify API behavior.
7. Verify frontend integration.
8. Verify event contracts and consumers.
9. Check for broken existing functionality.

Fix errors introduced by your changes.

Do not silently ignore failures.

## Step 5: Update Documentation

After completing the feature, update:

```text
H.md
```

Update the relevant sections:

- Technology stack if changed.
- Repository structure if changed.
- Architecture if changed.
- Microservice responsibilities if changed.
- API documentation.
- Database architecture.
- Prisma models and migrations.
- RabbitMQ events.
- Environment variables.
- Business workflows.
- Testing.
- Development commands.
- Known limitations.

Keep H.md synchronized with the actual implementation.

Do not regenerate the entire file unnecessarily.

---

# 16. Architecture Decision Rules

When choosing how to implement a feature, use these rules:

| Requirement | Preferred Location |
|---|---|
| User authentication | user-service |
| User profile | user-service |
| Project management | project-manager |
| Project templates | project-manager |
| Project build and preview | project-manager |
| AI execution | ai-generation |
| AI usage reporting | ai-generation |
| Wallet and credits | billing-service |
| Usage settlement | billing-service |
| Shared authentication utilities | libs/auth |
| Shared event contracts | libs/common |
| Shared RabbitMQ infrastructure | libs/messaging |
| Shared main Prisma infrastructure | libs/database |
| User interface | front/ |
| Frontend API methods | front/lib/api.ts |

This table defines existing ownership, not permission to move existing functionality.

For a new business domain, first evaluate whether it belongs inside an existing service or genuinely requires a new service.

Do not create a new microservice for every feature.

---

# 17. Forbidden Practices

Unless explicitly requested, NEVER:

- Rewrite the entire architecture.
- Replace NestJS with another backend framework.
- Replace Prisma with another ORM.
- Replace RabbitMQ with another message broker.
- Move business logic between services.
- Merge all microservices into one application.
- Create duplicate database access layers.
- Introduce unnecessary dependencies.
- Duplicate authentication implementations.
- Create multiple competing API clients in the frontend.
- Change existing event names or payloads without compatibility considerations.
- Modify unrelated application modules.
- Delete existing migrations.
- Reset databases.
- Expose credentials.
- Claim an unimplemented feature exists.
- Create an API Gateway merely because you think one is needed.
- Assume that a feature is complete because its UI exists.

Any major architectural change requires explicit user approval.

---

# 18. Handling Existing Code and Conflicts

If you find inconsistencies between:

- AGENTS.md
- H.md
- Actual source code

Use the following priority:

1. Actual implementation and configuration.
2. Database schemas and migrations.
3. Existing tests.
4. H.md.
5. AGENTS.md.

AGENTS.md defines architectural intentions and development constraints, but it does not override actual implementation facts.

If the actual implementation differs from documented architecture:

- Do not blindly follow outdated documentation.
- Identify the inconsistency.
- Avoid silently changing unrelated architecture.
- Update H.md when the discrepancy is resolved.
- Ask for clarification if a major architectural decision is required.

---

# 19. Final Response After Every Feature

After finishing a task, provide a concise report:

## Implemented
What was added or changed.

## Architecture
Which services and components were involved.

## Database
Which schemas, models, and migrations changed.

## Communication
Which APIs and RabbitMQ events were added or modified.

## Frontend
Which pages, components, and API methods changed.

## Testing
Which checks were executed and their results.

## Documentation
Which H.md sections were updated.

## Remaining Work
Anything incomplete, blocked, or requiring user attention.

Be honest about implementation status.

---

# 20. Final Principle

Your primary responsibility is to extend the existing Website Builder architecture, not redesign it.

Every new feature must feel like a natural extension of the current codebase.

Prefer consistency over novelty.

Prefer reuse over duplication.

Prefer clear service boundaries over tight coupling.

Prefer verified implementation over assumptions.

Understand first, plan second, implement third, verify fourth, document last.