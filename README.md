# EnrolDesk

Internal web app for telecom-provider staff who process enrolments for a
US-style government phone-discount programme (modelled on **Lifeline**, with a
simplified **synthetic** rule set — never real applicant data).

Staff create and review applications; deterministic rules and an LLM agent
**flag** problems for a human to decide. **No agent ever approves or rejects an
application** — a human always makes the call.

> This is a learning project built one milestone at a time. The full plan lives
> in [`docs/ROADMAP.md`](docs/ROADMAP.md); contributor and agent guidance is in
> [`AGENTS.md`](AGENTS.md).

---

## Contents

- [Project status](#project-status)
- [What it does](#what-it-does)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Quick start](#quick-start)
  - [Option A — full stack with Docker](#option-a--full-stack-with-docker)
  - [Option B — local dev](#option-b--local-dev)
- [Configuration](#configuration)
- [Testing](#testing)
- [Continuous integration](#continuous-integration)
- [Observability & error handling](#observability--error-handling)
- [Conventions & guardrails](#conventions--guardrails)
- [Documentation](#documentation)

---

## Project status

Built one milestone at a time (see [`docs/ROADMAP.md`](docs/ROADMAP.md) for the
detailed plan). Legend: ✅ done · 🟡 in review (open PR) · ⬜ not started ·
➖ out of scope.

### Done

**Phase 1 — Prototype** ✅
- 1.1 Service tests (fake repo, full service coverage); clean migrations
- 1.2 Indexes & query performance (100k synthetic seed, `EXPLAIN (ANALYZE)`,
  composite index, keyset/cursor pagination)
- 1.3 Next.js web app (App Router, TS strict; API types generated from OpenAPI)
- 1.4 Prototype ADRs & README

**Phase 2 — Engineering quality** 🟡 _(complete, in review as open PRs)_
- 2.1 GitHub repo, branch protection, PR template, CODEOWNERS, Dependabot
- 2.2 Zod env validation at startup; structured JSON logging (request id, PII
  redaction); one consistent error-response shape
- 2.3 Test pyramid — Jest (unit), Supertest (API e2e) against a real test DB,
  Vitest (web components), Playwright (browser e2e)
- 2.4 GitHub Actions CI (API, Web, E2E jobs with a Postgres service)
- 2.5 Agent guides (`AGENTS.md`, `CLAUDE.md`), spec template, review checklist
- 2.6 Docker — multi-stage non-root images; `docker compose` `full` profile

### Remaining

**Phase 3 — AI & agentic features** ⬜ _(needs an `ANTHROPIC_API_KEY`)_
- 3.1 LLM foundation (`LlmClient` + `AnthropicLlmClient` + `FakeLlmClient`;
  Zod-validated structured output, retries/timeouts, token/cost logging)
- 3.2 ⭐ Compliance Check Agent — deterministic rules + an LLM tool-calling
  agent that **flags** problems (never approves/rejects)
- 3.3 Evaluations (golden dataset, precision/recall per code, CI threshold)
- 3.4 RAG over policy docs ➖ **out of scope here** (handled in a separate
  project)
- 3.5 Staff AI Assistant (`POST /assistant/chat` over SSE; read-only tools)
- 3.6 MCP server exposing EnrolDesk tools

**Phase 4 — Multi-tenancy, auth & security** ⬜
- 4.1 Multi-tenant data model · 4.2 PostgreSQL Row-Level Security ·
  4.3 OIDC login & roles (Keycloak) · 4.4 Audit log & data protection

**Phase 5 — Event-driven systems & adapters** ⬜
- 5.1 Events & background jobs (Redis + BullMQ, outbox) · 5.2 Third-party
  adapters (mock verifier & duplicate-subscriber) · 5.3 Final pre-production
  review

**Phase 6 — Production** ➖ out of scope for now (Terraform/AWS, Sentry, PostHog).

## What it does

An application captures an applicant's details, address, and how they qualify.
Qualifying routes (simplified): `snap`, `medicaid`, `ssi`, `fpha` (Federal
Public Housing Assistance), `veterans_pension`, or `income` (household income
≤ 135% of the Federal Poverty Guidelines).

Staff list, filter, and open applications and create new ones. The rules the
system models (simplified for learning) include: one benefit per household, the
applicant must be an adult, no duplicate subscribers, and eligibility verified
against an external service. AI assists by surfacing likely problems — it never
decides.

## Architecture

```
Browser (Next.js, :3000) ──HTTP──► NestJS API (:4000) ──► PostgreSQL 18 (:5435)
        │                                  │
        │  typed client generated          └─ TypeORM, explicit migrations,
        │  from the API's OpenAPI schema       keyset pagination, composite indexes
        └─ server components call the API server-side; the browser calls it directly
```

In Docker the browser reaches the API on the published host port while server
components reach it over the internal compose network — see
[Configuration](#configuration).

The current slice is applications (create / list / detail). Later phases add the
LLM/agentic compliance features, auth (OIDC), and multi-tenancy; those are
tracked in the roadmap and are not built yet.

## Tech stack

| Layer | Tech |
| --- | --- |
| Web | Next.js 16 (App Router, TypeScript strict), React 19, Tailwind, React Hook Form + Zod |
| API | NestJS 12 (REST + OpenAPI/Swagger), TypeScript strict |
| Data | PostgreSQL 18, TypeORM with explicit migrations (`synchronize: false`) |
| Types | API types generated from the OpenAPI schema (`openapi-typescript` + `openapi-fetch`) — never hand-written |
| Config & logs | Zod-validated env at startup, structured JSON logging (`nestjs-pino`) with request ids and PII redaction |
| Tests | Jest (unit), Supertest (API e2e), Vitest + Testing Library (web components), Playwright (browser e2e) |
| CI | GitHub Actions (lint, tests, build, e2e) |
| Packaging | Multi-stage, non-root Docker images; `docker compose` `full` profile |

## Repository layout

```
enroldesk/
├── docker-compose.yml       # db (always) + api/web under the `full` profile
├── docker/initdb/           # Postgres init scripts (creates the test database)
├── AGENTS.md / CLAUDE.md     # how to work in this repo (humans + AI agents)
├── api/                      # NestJS API
│   ├── Dockerfile
│   ├── src/
│   │   ├── applications/     # entity, DTOs, service, controller, cursor codec
│   │   ├── config/           # Zod env validation
│   │   ├── logging/          # pino config: request id, PII redaction
│   │   ├── common/           # global exception filter (consistent error shape)
│   │   ├── migrations/       # reviewed, checked-in TypeORM migrations
│   │   ├── health/           # GET /health
│   │   ├── scripts/          # seed.ts (100k synthetic rows)
│   │   └── data-source.ts    # standalone DataSource for the TypeORM CLI
│   └── test/                 # Supertest e2e + the test-DB harness
├── web/                      # Next.js app
│   ├── Dockerfile
│   ├── e2e/                  # Playwright specs
│   └── src/
│       ├── app/applications/ # list, new, [id] pages
│       ├── components/        # StatusBadge, ...
│       └── lib/               # typed API client + generated api-types.ts
└── docs/
    ├── adr/                  # architecture decision records
    ├── specs/                # feature spec template
    ├── perf/                 # EXPLAIN (ANALYZE) analysis
    ├── review-checklist.md
    └── ROADMAP.md
```

## Quick start

**Prerequisites:** Node.js 24+, Docker Desktop, npm 11+.

This machine runs other services, so EnrolDesk uses deliberately unusual ports:
PostgreSQL **5435**, API **4000**, web **3000**.

### Option A — full stack with Docker

Runs the database, API, and web app together. The API applies migrations on
startup.

```bash
cp .env.example .env            # set POSTGRES_PASSWORD
docker compose --profile full up --build
```

- Web: http://localhost:3000
- API: http://localhost:4000 (OpenAPI docs at `/docs`)

Plain `docker compose up -d` (no profile) starts just the database, which is
what you want for local dev below.

### Option B — local dev

**1. Database**

```bash
cp .env.example .env            # set POSTGRES_PASSWORD
docker compose up -d            # Postgres on :5435, with a healthcheck
```

**2. API**

```bash
cd api
cp .env.example .env            # match DATABASE_URL password; NODE_ENV, LOG_LEVEL
npm install
npm run migration:run           # build + apply migrations to a fresh DB
npm run seed                    # optional: 100k synthetic rows
npm run start:dev               # http://localhost:4000, docs at /docs
```

**3. Web**

```bash
cd web
cp .env.example .env.local
npm install
npm run gen:api                 # generate API types (needs the API on :4000)
npm run dev                     # http://localhost:3000
```

Open http://localhost:3000, create an application, and it appears in the list.

## Configuration

Secrets are never committed — only `*.env.example` files are tracked. Copy each
to its real `.env` / `.env.local` and fill in the values.

The API validates its environment at startup (Zod); a missing or invalid
variable fails the boot with a clear message rather than a confusing error
later.

| Variable | Where | Notes |
| --- | --- | --- |
| `POSTGRES_USER/PASSWORD/DB` | root `.env` | Used by the db container and compose interpolation |
| `DATABASE_URL` | `api/.env` | Postgres connection string |
| `PORT`, `NODE_ENV`, `LOG_LEVEL`, `CORS_ORIGINS` | `api/.env` | Validated at startup |
| `NEXT_PUBLIC_API_URL` | `web/.env.local` | API URL the **browser** uses (baked at build) |
| `API_URL_INTERNAL` | `web` (Docker) | API URL **server components** use; defaults to `NEXT_PUBLIC_API_URL` outside Docker |

The web app's e2e database (`enroldesk_test`) is derived from `DATABASE_URL`
automatically and created/migrated by the test harness, so there is no second
secret to manage.

## Testing

Tests run at the lowest tier that can catch the bug (see the pyramid in
[`AGENTS.md`](AGENTS.md)):

| Tier | Tool | Location |
| --- | --- | --- |
| Unit | Jest | `api/src/**/*.spec.ts` |
| API e2e (real Postgres) | Supertest | `api/test/*.e2e-spec.ts` |
| Web component | Vitest + Testing Library | `web/src/**/*.test.tsx` |
| Browser e2e | Playwright | `web/e2e/*.spec.ts` |

```bash
# api/
npm run format && npm run lint && npm test      # format, lint, unit
npm run test:e2e                                # Supertest e2e (needs the db up)

# web/
npm run lint && npm test && npm run build       # lint, Vitest, build
npm run test:e2e                                # Playwright (boots api + web itself)
```

We never weaken a test, lint rule, or validation to make something pass — we fix
the cause.

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every pull
request (and pushes to `main`) in three jobs:

- **API** — `format:check`, lint, unit tests, build, and Supertest e2e against a
  `postgres:18` service container.
- **Web** — lint, Vitest component tests, `next build`.
- **E2E** — Playwright create→list against a Postgres service (Playwright boots
  the API and web dev server; the HTML report is uploaded as an artifact).

A broken test turns CI red. Runs are cancelled when superseded by a new push.

## Observability & error handling

- **Structured logs** — JSON via `nestjs-pino`, with an `x-request-id` on every
  log line and response header (reused from an inbound header or minted), and
  PII redaction (names, DOB, phone, email, address) as a backstop.
- **One error shape** — every error response is
  `{ statusCode, error, message, requestId, path, timestamp }`. Validation 400s
  keep their per-field `message` array; unexpected errors become a generic 500
  with the detail logged server-side, never leaked.

## Conventions & guardrails

- **No automated approve/reject** of applications — AI flags, humans decide.
- **Never use real applicant data**; treat all applicant fields as PII.
- **`synchronize: false`** — schema changes only through reviewed migrations; an
  applied migration is immutable (write a new one).
- **No hand-written API types in the web app** — regenerate with `gen:api`.
- **Conventional Commits** (`feat(api): …`, `test(web): …`), one branch + PR per
  milestone; self-review against [`docs/review-checklist.md`](docs/review-checklist.md).

## Documentation

- [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) — how to work in this repo.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — the full plan and milestones.
- [`docs/adr/`](docs/adr) — architecture decision records.
- [`docs/specs/TEMPLATE.md`](docs/specs/TEMPLATE.md) — feature spec template.
- [`docs/perf/`](docs/perf) — query-performance analysis.
- [`docs/review-checklist.md`](docs/review-checklist.md) — PR review checklist.
