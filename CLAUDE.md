# CLAUDE.md

**[`AGENTS.md`](AGENTS.md) is the source of truth** for how to work in this
repo — read it first. This file only restates the things most worth loading
into every Claude Code session.

## Hard rules (never cross)

- **No agent may ever approve or reject an application.** AI flags; humans
  decide.
- **Never use real applicant data.** All applicant fields are PII — redacted in
  logs, never in URLs or third-party requests.
- **Never weaken a test, lint rule, or validation to make it pass.** Fix the
  cause.
- **Never commit secrets.** Only `*.env.example` is tracked; keep it current.
- **Read every generated migration before running it.**

## Working style

- Work one milestone at a time (see [`docs/ROADMAP.md`](docs/ROADMAP.md)): short
  plan → small Conventional Commits → explain the *why* (EF Core / ASP.NET
  analogies land well) → leave one small exercise → finish with how to verify
  and 2–3 interview-style questions.
- Every change ends green: in `api/`, `npm run format && npm run lint &&
  npm test`; web tests pass too. CI must stay green.
- Branch + PR per milestone. Self-review against
  [`docs/review-checklist.md`](docs/review-checklist.md).

## Fast orientation

- Monorepo: `api/` (NestJS), `web/` (Next.js), `docs/`. Framework specifics are
  in `api/AGENTS.md` and `web/AGENTS.md`.
- Postgres runs in Docker on `:5435`; schema changes only via reviewed
  migrations (`synchronize` is off).
- The web app's API types are generated from OpenAPI, never hand-written.
- Phase 6 (Terraform/AWS, Sentry, PostHog) is out of scope for now.
