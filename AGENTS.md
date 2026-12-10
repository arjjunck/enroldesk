# AGENTS.md — working in EnrolDesk

This is the project-wide guide for humans and AI coding agents. The framework
specifics live in the nested guides — [`api/AGENTS.md`](api/AGENTS.md) (NestJS)
and [`web/AGENTS.md`](web/AGENTS.md) (Next.js) — and an agent reads the nearest
one; this file covers the monorepo as a whole. Claude Code also reads
[`CLAUDE.md`](CLAUDE.md), which points here.

EnrolDesk is a **learning project** that mirrors a mid-level SWE role: an
internal app for telecom staff handling enrolments for a (synthetic, simplified)
US phone-discount programme modelled on Lifeline. The full brief and the
milestone roadmap are in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Repository map

```
api/    NestJS REST API (OpenAPI), TypeORM + PostgreSQL        → api/AGENTS.md
web/    Next.js App Router front end (TS strict)               → web/AGENTS.md
docs/   ADRs (docs/adr), specs (docs/specs), perf notes, roadmap
docker/ Postgres init scripts (docker-entrypoint-initdb.d)
```

The database runs in Docker (`docker compose up -d db`), Postgres 18 on host
port **5435**. Copy each `.env.example` to `.env` before running.

## Non-negotiable guardrails

These are product and safety rules, not style preferences. Do not cross them.

1. **No agent (or automated step) may ever approve or reject an application.**
   AI may *flag* problems and surface them to staff; a human always decides.
2. **Never use real applicant data.** The programme rules here are synthetic.
   Treat all applicant fields (name, DOB, phone, email, address) as PII:
   they are redacted in logs and must never be put in URLs, query strings, or
   third-party requests.
3. **Never weaken a test, a lint rule, or validation to make something pass.**
   Fix the cause. A red test is a finding, not an obstacle.
4. **Never commit secrets.** Only `*.env.example` files are tracked. Keep them
   current when you add or change a config variable.
5. **Read every generated migration before running it.** TypeORM's generator is
   a starting point, not ground truth — check the up/down SQL by hand.

## Commands

Run these from `api/` or `web/` respectively.

| Task | `api/` | `web/` |
| --- | --- | --- |
| Install | `npm ci` | `npm ci` |
| Dev server | `npm run start:dev` | `npm run dev` |
| Lint | `npm run lint` | `npm run lint` |
| Format (write / check) | `npm run format` / `npm run format:check` | — |
| Unit tests | `npm test` | `npm test` (Vitest) |
| e2e tests | `npm run test:e2e` (Supertest) | `npm run test:e2e` (Playwright) |
| Build | `npm run build` | `npm run build` |

Database (from the repo root):

```bash
docker compose up -d db          # Postgres on :5435
npm --prefix api run migration:run
npm --prefix api run seed        # 100k faker rows (optional)
```

Before opening a PR, the API must pass `npm run format && npm run lint &&
npm test`, and both packages' test suites must be green. CI runs all of this
(see [`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

## Conventions

- **TypeScript strict** everywhere. No `any` to dodge a type — model it.
- **Conventional Commits** (`feat:`, `fix:`, `test:`, `docs:`, `chore:`,
  `ci:`, `style:`, `perf:`, `refactor:`), scoped by package where it helps
  (`feat(api): …`). Small, focused commits.
- **One branch + PR per milestone.** Keep the PR description's "what / why /
  how it was tested" sections filled in.
- **The web app never hand-writes API types.** They are generated from the
  API's OpenAPI schema (`npm --prefix web run gen:api`); a contract change shows
  up as a TypeScript error in the web app.
- **Migrations, never `synchronize`.** The schema changes only through a
  reviewed migration file.
- **Validate at the edges.** The API re-validates every request body
  (`class-validator` DTOs) even though the web form validates with Zod — never
  trust the client. There is one consistent error-response shape
  (`{ statusCode, error, message, requestId, path, timestamp }`).

## How to add a feature

1. Write a short spec from [`docs/specs/TEMPLATE.md`](docs/specs/TEMPLATE.md)
   — especially the data model, validation rules, errors, and test plan.
2. If the data model changes: edit the entity, **generate** a migration, read
   it, then run it.
3. Implement the service + controller; keep business rules in the service.
4. Cover the behaviour you changed with tests at the right tier (see below).
   Regenerate web API types if the contract changed.
5. Run format + lint + tests; open a PR; self-review against
   [`docs/review-checklist.md`](docs/review-checklist.md).

## Testing pyramid

Test at the lowest tier that can catch the bug:

- **Unit** (fast, no I/O) — service logic with a fake repository, DTO
  validation, pure helpers. The bulk of the tests.
- **API e2e** (Supertest, real Postgres) — the HTTP contract: status codes,
  the error shape, validation, pagination. Uses an auto-provisioned
  `enroldesk_test` database.
- **Web component** (Vitest + Testing Library, jsdom) — UI logic and form
  validation, with the router and API client mocked.
- **Browser e2e** (Playwright) — a few critical user journeys end to end
  (e.g. create an application → see it in the list). Keep these few.

## For AI agents specifically

- This is a teaching repo: prefer clear, idiomatic code and explain the *why*
  in the PR. Arjun comes from C#/.NET — EF Core / ASP.NET analogies help.
- Verify the real state before changing anything (`git log --oneline`,
  run the tests) and report what you find.
- Phase 6 (Terraform/AWS, Sentry, PostHog) is **out of scope** for now.
- When in doubt about a product rule, flag it for a human — do not invent
  eligibility logic.
