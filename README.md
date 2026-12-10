# EnrolDesk

Internal web app for telecom provider staff who process enrolments for a
US-style government phone-discount programme (modelled on Lifeline, with a
simplified **synthetic** rule set — never real applicant data).

Staff create and review applications; deterministic rules and an LLM agent
**flag** problems for a human to decide. No agent ever approves or rejects an
application.

> This is a learning project. See [`docs/ROADMAP.md`](docs/ROADMAP.md) for the
> full plan and milestones.

## Stack

| Layer | Tech |
| --- | --- |
| Web | Next.js 16 (App Router, TypeScript strict), Tailwind, React Hook Form + Zod |
| API | NestJS (REST + OpenAPI/Swagger), TypeScript |
| Data | PostgreSQL 18, TypeORM with explicit migrations |
| Types | API types generated from the OpenAPI schema (`openapi-typescript` + `openapi-fetch`) |

Architecture decisions live in [`docs/adr/`](docs/adr). Query-performance
analysis is in [`docs/perf/`](docs/perf).

## Prerequisites

- Node.js **24.15+** (some Nest packages want ≥ 24.15)
- Docker Desktop (for PostgreSQL)
- npm 11+

## Ports

This machine runs other services, so EnrolDesk uses deliberately unusual ports:

| Port | Used by |
| --- | --- |
| 5435 | EnrolDesk PostgreSQL (Docker) |
| 4000 | EnrolDesk API |
| 3000 | EnrolDesk web app |

## Running it

### 1. Database

```bash
cp .env.example .env        # set POSTGRES_PASSWORD
docker compose up -d        # Postgres on :5435, with a healthcheck
```

### 2. API

```bash
cd api
cp .env.example .env        # set DATABASE_URL password to match
npm install
npm run migration:run       # build + apply migrations to a fresh DB
npm run seed                # optional: 100k synthetic rows (SEED_COUNT to change)
npm run start:dev           # http://localhost:4000, docs at /docs
```

### 3. Web

```bash
cd web
cp .env.example .env.local
npm install
npm run gen:api             # generate API types (needs the API running on :4000)
npm run dev                 # http://localhost:3000
```

Open http://localhost:3000, create an application, and it appears in the list.

## Testing & quality

Run before every commit (both packages):

```bash
# api/
npm run format && npm run lint && npm test
```

```bash
# web/
npm run lint && npm run build
```

- `api`: Jest unit tests beside the code (`*.spec.ts`), 100% coverage on the
  service layer. `npm run test:cov` for coverage, `npm run test:e2e` for e2e.
- Linting is `oxlint --type-aware`; formatting is Prettier. We never weaken a
  test, lint rule, or validation to make something pass — we fix the cause.

## Repository layout

```
enroldesk/
├── docker-compose.yml      # Postgres 18 (:5435), healthcheck, named volume
├── api/                    # NestJS API
│   └── src/
│       ├── applications/   # entity, DTOs, service, controller, cursor codec
│       ├── migrations/     # reviewed, checked-in TypeORM migrations
│       ├── health/         # GET /health
│       ├── scripts/        # seed.ts
│       └── data-source.ts  # standalone DataSource for the TypeORM CLI
├── web/                    # Next.js app
│   └── src/
│       ├── app/applications/   # list, new, [id] pages
│       ├── components/         # StatusBadge, ...
│       └── lib/                # typed API client + generated api-types.ts
└── docs/
    ├── adr/                # architecture decision records
    ├── perf/               # EXPLAIN analysis
    └── ROADMAP.md          # project plan
```

## Key conventions

- **`synchronize: false`** — schema changes only ever go through reviewed
  migrations. An already-applied migration is immutable; change the schema with
  a new one.
- **No hand-written API types in the web app** — regenerate with
  `npm run gen:api` after an API contract change.
- Conventional Commits (`feat(api): ...`, `test(web): ...`).
