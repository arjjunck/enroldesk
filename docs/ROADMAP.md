# EnrolDesk: project brief and roadmap

> Paste this file into the agent at the start of a session, or tell it:
> "Read docs/ROADMAP.md and continue from the first unchecked milestone."

## 0. Instructions for the coding agent (read first)

You are helping a mid-level engineer, Arjun, build a learning project that
mirrors this job:

> Software Engineer (Mid-Level), Waterford (hybrid). Stack: Next.js, NestJS
> (REST/OpenAPI), PostgreSQL, TypeScript, AWS + Terraform. Builds LLM-powered
> and agentic features (tool use, multi-step workflows, evaluation, guardrails),
> AI assistants for provider staff, and automated checks on enrolment and
> compliance workflows (US Lifeline programme). Uses AI coding agents daily:
> writes specs and reviews generated code. Testing from unit to e2e, GitHub
> Actions CI, ADRs, code review. Desirable: PostgreSQL RLS / multi-tenancy, MCP,
> RAG, evaluating non-deterministic output, event-driven systems, third-party
> adapters, Docker, OIDC, Sentry, PostHog, SOC 2.

The goal is **learning**, not just a finished app. Arjun must be able to explain
and repeat every part on his own afterwards. So:

- **Verify the real state first.** Run `git log --oneline`, `npm test` and
  `npm run lint` in `api/`. Report differences before changing anything.
- **Work one milestone at a time.** For each: start with a short plan (what,
  why it matters for the job, files touched); make small Conventional Commits;
  explain the "why" in plain language (Arjun knows C#/.NET and LINQ — EF Core /
  ASP.NET analogies help); leave one small exercise for Arjun; finish with what
  changed, how to verify, and 2–3 interview-style questions.
- **Never weaken tests, linting or validation to make something pass.** Fix the
  cause.
- **Never commit secrets (`.env`).** Keep `.env.example` current.
- **Read every generated migration before running it.**
- Keep CI green. Every milestone ends with `npm run format && npm run lint &&
  npm test` passing.
- **Out of scope for now:** Phase 6 (Terraform/AWS, Sentry, PostHog, CloudWatch).

## 1. The product

EnrolDesk is an internal web app for telecom-provider staff who handle
enrolments for a US-style government phone-discount programme (modelled on
Lifeline). The rules are a **simplified, synthetic** version for learning.
**Never use real applicant data.**

- An application holds applicant details, an address, and how they qualify.
- Qualifying routes: `snap`, `medicaid`, `ssi`, `fpha` (Federal Public Housing
  Assistance), `veterans_pension`, or `income` (household income ≤ 135% of the
  Federal Poverty Guidelines).
- Key rules to model (simplified): one benefit per household, the applicant must
  be an adult, no duplicate subscribers, eligibility verified with an external
  service (mock adapters here).
- Staff review applications. AI agents **flag** problems; humans decide.
  **No agent may ever approve or reject an application.**

## 2. Target architecture (before production)

```
Browser (Next.js, :3000) ──HTTP/OIDC──► NestJS API (:4000) ──► PostgreSQL 18 + pgvector (:5435)
       │                                   │     │                   ▲ RLS per provider
       │ staff assistant chat (SSE)        │     └─► Redis + BullMQ ──┤ (jobs: compliance checks)
       │                                   ├─► LLM provider (Anthropic) via an LlmClient interface
       │                                   ├─► Mock Eligibility Verifier adapter (HTTP)
       │                                   └─► Mock Duplicate Subscriber DB adapter (HTTP)
Keycloak (:8081, local OIDC IdP)           MCP server (stdio / HTTP) exposing EnrolDesk tools
```

Monorepo: `api/` and `web/` siblings, plus `docs/` (ADRs, specs) and `evals/`.

## 3. Roadmap

### Phase 1 — Finish the prototype

- [x] **1.1 Clean up & finish service tests.** Loose ends; finish
  `applications.service.spec.ts` (fake repo via `getRepositoryToken`); 100%
  service coverage; fresh DB migrates cleanly.
- [x] **1.2 Indexes & query performance.** 100k faker seed; `EXPLAIN (ANALYZE,
  BUFFERS)` comparison; composite index via migration; keyset (cursor)
  pagination; `docs/perf/applications-list.md`.
- [x] **1.3 Next.js web app.** `web/` (App Router, TS strict); API types from
  `/docs-json` via `openapi-typescript` + `openapi-fetch`; pages
  `/applications`, `/applications/new`, `/applications/[id]`; CORS via
  `CORS_ORIGINS`.
- [x] **1.4 Prototype ADRs & README.** ADRs 0001–0003; root README.

### Phase 2 — Engineering quality (team workflow)

- [ ] **2.1 GitHub, branches & PRs.** Private repo, protect `main`, PR template,
  CODEOWNERS, Dependabot. Every milestone becomes a branch + PR.
- [ ] **2.2 Config validation & logging.** Zod env validation in
  `ConfigModule.validate`; `nestjs-pino` structured logs; request id; PII
  redaction; one error-response format.
- [ ] **2.3 Test pyramid.** `enroldesk_test` DB; API e2e with Supertest; web
  component tests (Vitest + Testing Library) + Playwright e2e.
- [ ] **2.4 GitHub Actions CI.** api + web jobs with a postgres service
  container, caching, concurrency group; a broken test turns CI red.
- [ ] **2.5 Working with AI coding agents.** Rewrite `AGENTS.md`, add
  `CLAUDE.md`, `docs/specs/TEMPLATE.md`, `docs/review-checklist.md`.
- [ ] **2.6 Docker for the whole stack.** Multi-stage Dockerfiles (non-root);
  compose profile `full` running db + api + web.

### Phase 3 — AI & agentic features

- [ ] **3.1 LLM foundation.** `LlmClient` + `AnthropicLlmClient` + `FakeLlmClient`;
  Zod-validated structured output with retry; timeouts/backoff; token/cost
  logging; `prompt_version`; PII minimisation.
- [ ] **3.2 ⭐ Compliance Check Agent.** Deterministic rules (`UNDER_18`,
  `DUPLICATE_SUBSCRIBER`, `DUPLICATE_HOUSEHOLD`, `ZIP_STATE_MISMATCH`,
  `ELIGIBILITY_UNVERIFIED`) + an LLM tool-calling agent; findings stored; agent
  only flags; prompt-injection defence.
- [ ] **3.3 Evaluations.** Golden dataset (~40 cases); `eval:compliance` runner;
  precision/recall per code; false-flag rate; CI threshold.
- [ ] **3.4 RAG over policy docs.** pgvector; embeddings via a `EmbeddingClient`;
  `policy_chunks` + HNSW; `search_policy`; findings cite sources.
- [ ] **3.5 Staff AI Assistant.** `POST /assistant/chat` (SSE); read-only tools;
  guardrails; cited answers; chat side panel.
- [ ] **3.6 MCP server.** Official TS SDK; `search_applications`,
  `get_application`, `list_findings`, `run_compliance_check`; ADR.

### Phase 4 — Multi-tenancy, auth & security

- [ ] **4.1 Multi-tenant data model** (`providers`, `provider_id` everywhere,
  expand→migrate→contract).
- [ ] **4.2 PostgreSQL Row-Level Security** (non-owner app role, `FORCE RLS`,
  per-request `SET LOCAL app.provider_id`, isolation tests, ADR).
- [ ] **4.3 OIDC login & roles** (Keycloak, Auth.js, JWT/JWKS, `@Roles()`,
  decision endpoint).
- [ ] **4.4 Audit log & data protection** (append-only `audit_events`, column
  encryption, SOC 2 control mapping).

### Phase 5 — Event-driven systems & adapters

- [ ] **5.1 Events & background jobs** (Redis + BullMQ, transactional outbox,
  idempotency, DLQ).
- [ ] **5.2 Third-party adapters** (mock Eligibility Verifier & Duplicate
  Subscriber Registry; ports & adapters; circuit breaker; contract tests; ADR).
- [ ] **5.3 Final pre-production review** (C4 diagrams, demo script, incident
  write-up).

### Phase 6 — Production (OUT OF SCOPE until asked)

Terraform on AWS, Sentry, PostHog, CloudWatch, deploy pipelines.

## 4. Interview questions to be able to answer by the end

1. Why `synchronize: false`, and how do you ship a schema change with zero
   downtime (expand/contract)?
2. When is a composite index better than a single-column one? Read this EXPLAIN.
3. Why keyset pagination over OFFSET?
4. How does RLS guarantee tenant isolation, and what bypasses RLS?
5. Why deterministic rules *and* an LLM agent? Why can't the agent approve?
6. How do you evaluate a non-deterministic system? Precision vs recall for flags?
7. How do you defend against prompt injection in applicant-supplied text?
8. What did you send to the LLM, and how did you minimise PII?
9. What happens if the eligibility partner is down? (circuit breaker, fail
   closed, outbox, retries, idempotency)
10. Show a spec you wrote and a bug you caught reviewing AI-generated code.
