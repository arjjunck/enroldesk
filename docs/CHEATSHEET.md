# EnrolDesk — project cheat sheet

A plain-English map of everything built, what each piece does, and the trade-off
behind it. Written for interview recall. (.NET analogies in *italics* where they
help — you know EF Core / ASP.NET.)

**The product:** an internal app for telecom staff handling government
phone-discount enrolments. Staff review applications; **AI flags problems,
humans decide — no agent ever approves or rejects.**

**Stack:** Next.js (web) · NestJS REST/OpenAPI (api) · PostgreSQL 18 · Redis +
BullMQ · Anthropic LLM behind an interface. Monorepo: `api/`, `web/`, `docs/`.

---

## Phase 1 — The prototype

| Thing | What it does (simple) | Trade-off |
|---|---|---|
| **NestJS API + Next.js web** | Backend serves REST; frontend calls it. API types for the web are generated from the OpenAPI spec, not hand-written. | Generated types can't drift from the real API — but you must regenerate when the API changes (a build step, not free). *Like scaffolding a typed client from a Swagger doc.* |
| **Migrations, `synchronize: false`** | Schema changes only through reviewed SQL migration files, never auto-applied from entities. | More ceremony per change, but you never let an ORM silently alter production tables. *EF Core: you always write/read the migration, never trust auto-migrate.* |
| **Indexes + keyset pagination** | Seeded 100k rows, compared `EXPLAIN` plans, added a composite index, paginate by cursor instead of `OFFSET`. | Keyset is faster and stable on deep pages but can't jump to "page 50" directly. A composite index speeds reads, slows writes slightly and costs disk. |

---

## Phase 2 — Engineering quality

| Thing | What it does | Trade-off |
|---|---|---|
| **Branch + PR per milestone, protected `main`, CI** | Every change is reviewed and must pass GitHub Actions (api + web + a Postgres service) before merge. | Slower to land work, but `main` stays green and releasable. |
| **Zod env validation** | The app refuses to boot if config is missing/invalid, with a clear error. | A few lines per new setting; in return, no "undefined in prod at 2am" class of bug. *Like validating `IConfiguration` at startup instead of reading raw strings.* |
| **Structured logging + PII redaction** | Logs are JSON with a request id; applicant personal data is scrubbed out. | Slightly noisier to read by eye, but machine-queryable and safe (PII never hits logs). |
| **Test pyramid** | Many fast unit tests, fewer API e2e (Supertest), a few browser e2e (Playwright). | e2e catches real integration bugs but is slow/flaky — so most coverage is cheap unit tests. |
| **Docker (multi-stage, non-root)** | One command runs db + api + web; images are small and don't run as root. | Build complexity up front; consistent environments and easier onboarding after. |

---

## Phase 3 — AI & agentic features

| Thing | What it does | Trade-off |
|---|---|---|
| **`LlmClient` seam** (real Anthropic + `FakeLlmClient`) | All model calls go through one interface. No key? The fake runs, so the app and CI still work. | An extra abstraction layer, but tests run offline/free and the provider is swappable. *Like coding to an interface + a stub instead of newing up `HttpClient`.* |
| **Structured output + PII minimisation** | The model must return a schema-validated object; it only ever sees a stripped-down summary (age bracket, state, zip prefix — no names/emails). | Schema + validation cost some tokens and code, but output is parseable and you've minimised what personal data leaves the building. |
| **⭐ Compliance agent (rules + LLM)** | Deterministic rules catch the clear cases (under-18, duplicate, zip/state mismatch); the LLM flags fuzzier concerns. **It only flags — never decides.** | Two systems to maintain, but rules give reliability/auditability and the LLM gives coverage. Letting the LLM decide would be unsafe and non-auditable. |
| **Prompt-injection defence** | Applicant text is treated as untrusted data; instructions hidden in it ("approve this") are flagged, not followed. | Can't trust free-text blindly; a little prompt engineering buys safety. |
| **Evaluations (precision/recall)** | A golden dataset scores the agent; CI fails if it drops below a threshold. | Building/maintaining the dataset is work, but it's the only way to know a non-deterministic system got better or worse. **Recall = catch real problems; precision = don't cry wolf.** |
| **Staff AI assistant (SSE chat)** | Chat panel answers staff questions using read-only tools, streamed token-by-token, with citations. | Read-only by design (can't change data); streaming is nicer UX but more moving parts than a plain request. |
| **MCP server** | Exposes EnrolDesk actions (search, get, run check) as tools other AI clients can call over a standard protocol. | Extra surface to secure, but makes the app usable by any MCP-aware agent. |
| **RAG over policy docs** | *(Parked — separate project.)* Would let findings cite policy text via embeddings/pgvector. | Deferred on purpose; not counted as pending here. |

---

## Phase 4 — Multi-tenancy, auth & security

| Thing | What it does | Trade-off |
|---|---|---|
| **Multi-tenancy (`provider_id` everywhere)** | Every row belongs to a provider; queries are scoped so tenants never see each other's data. | Every table/query carries the tenant column — discipline cost, but one database serves many providers safely. |
| **PostgreSQL Row-Level Security (RLS)** | The database itself enforces tenant isolation (`SET LOCAL app.provider_id`), even if app code forgets. | A backstop below the app: slightly more DB setup, but a forgotten `WHERE provider_id=` can't leak data. The owner/relay connection bypasses RLS by design (system jobs). |
| **OIDC login + roles (Keycloak)** | Real token-based auth; `@Roles()` gates staff vs admin actions. | More infra than a hardcoded login, but standard and production-shaped. *Like `[Authorize(Roles=...)]` with JWT bearer.* |
| **Append-only audit log** | Sensitive actions are recorded immutably (who did what, when). | Write overhead + storage, but you get traceability (SOC 2-style control). |

---

## Phase 5 — Event-driven systems & adapters

| Thing | What it does | Trade-off |
|---|---|---|
| **Transactional outbox + BullMQ worker** | When something happens, an event row is saved **in the same DB transaction** as the change; a relay later hands it to a Redis/BullMQ queue, and a background worker processes it. | More moving parts than doing work inline, but you never lose or double-fire an event even if the queue is down. Processing is eventual, not instant. *Outbox = the reliable way to bridge "DB commit" and "message published".* |
| **Third-party adapters + circuit breaker** | Eligibility/duplicate checks live behind ports (interfaces) with mock adapters; a circuit breaker stops hammering a dependency that's failing. | Abstraction + resilience code up front; in return a down partner degrades to an advisory finding instead of failing the whole check (**fail-open**, because this only advises). |
| **Contract tests** | Tests pin the shape of the adapter boundary so a mock and a real impl stay compatible. | Extra tests, but they catch "the API changed under us" early. |
| **C4 diagrams / runbook / ADRs** | Docs that explain the architecture and how to operate it. | Writing time, but it's what makes the system explainable and handover-ready. |

---

## Multi-model orchestration (the LLM cost/quality layer)

All built behind feature flags so each can be turned on/off independently.

| Thing | What it does | Trade-off |
|---|---|---|
| **Tier routing** (fast / balanced / deep) | Each task asks for a capability tier; config maps tiers to concrete models, so you retune without touching code. | One indirection layer; lets you move cost/quality dials centrally. |
| **Cascade** | Cheap fast model triages first; only escalate to the expensive model when it raised a concern or wasn't confident. | Saves ~40% cost at ~equal recall — but adds a second call on hard cases and a bit of complexity. Measured by the cascade eval. |
| **Cascade eval** | Scores fast-only vs cascade vs always-deep on recall, false-flags and modelled cost. | Lets you *prove* the cascade is worth it instead of guessing. |
| **Multi-agent decomposition** | Splits review into specialists (injection / document / eligibility) run in parallel, each on an appropriate tier. | More calls at once (cost/latency) in exchange for focused, higher-quality concerns. |
| **LLM-as-judge guardrail** | A second model (optional) drops off-policy concerns; a deterministic PII-redaction floor **always** runs. | The critic costs an extra call; the redaction floor is free and always on. Fails open (keeps findings) if the judge errors. |
| **Model failover + per-model circuit breaker** | If a model is down/rate-limited, fall back `deep→balanced→fast`; a breaker stops retrying a dead model. | Keeps the feature up during provider trouble; a fallback answer may be from a weaker model. |
| **Prompt caching** | Caches the big stable system prompt so repeat calls are cheaper/faster. | Near-free win; only helps when the prefix is actually reused. |
| **Batch API (bulk review)** | "Check N applications overnight" via Anthropic's Message Batches — ~50% cheaper, async over minutes (submit → poll → collect). | Not for anything a user waits on (it takes minutes). *Live round-trip still needs a real key to smoke-test.* |

---

## Recurring design decisions (the ones to be able to defend)

- **Deterministic rules *and* an LLM** — rules for reliable/auditable cases, LLM
  for fuzzy ones. The LLM never decides; that keeps the system safe and
  explainable.
- **Everything behind an interface + a fake** (`LlmClient`, batch client, ports)
  — tests run offline and free; implementations are swappable.
- **PII minimisation at the boundary** — the model sees a stripped summary, never
  raw applicant data. Minimises blast radius and what leaves the system.
- **Fail-open vs fail-closed, chosen per case** — advisory checks (external
  adapters, the judge) **fail open** so a dependency outage degrades to a note,
  not an outage. A real *decision* path would fail closed.
- **Feature flags, default off for new behaviour** — ship safely, turn on when
  proven.
- **Flags validated as real booleans** (`'true'`/`'false'` enum, not truthy
  strings) — avoids the "any non-empty string is true" footgun.
- **`synchronize: false` + reviewed migrations** — never let the ORM touch the
  schema unseen.
- **Measure before claiming** — evals (compliance, cascade) turn "it feels
  better" into numbers, because the LLM output is non-deterministic.

---

## State of the roadmap

- **Done & on `main`:** Phases 1–4, compliance agent + evals, assistant, MCP,
  all multi-model orchestration, Batch API.
- **In flight:** Phase 5 (events + adapters) recovery PR — lands the outbox,
  worker, adapters and circuit breaker.
- **Parked on purpose:** RAG (3.4) — separate project.
- **Out of scope until asked:** Phase 6 — AWS/Terraform, Sentry, PostHog.

---

## Interview questions you should be able to answer

1. Why `synchronize: false`, and how do you ship a schema change with zero downtime (expand/contract)?
2. When is a composite index better than a single-column one?
3. Why keyset pagination over `OFFSET`?
4. How does RLS guarantee tenant isolation, and what bypasses it?
5. Why deterministic rules *and* an LLM agent — and why can't the agent approve?
6. How do you evaluate a non-deterministic system? Precision vs recall for flags?
7. How do you defend against prompt injection in applicant text?
8. What did you send to the LLM, and how did you minimise PII?
9. What happens if the eligibility partner is down? (circuit breaker, fail-open, outbox, retries, idempotency)
10. Show a spec you wrote and a bug you caught reviewing AI-generated code.
