# 5. Enforce tenant isolation with PostgreSQL Row-Level Security

Date: 2026-12-25

## Status

Accepted

## Context

EnrolDesk is multi-tenant: every applicant row belongs to a `provider`
(Milestone 4.1 added `provider_id` to `applications` and `compliance_findings`).
The application layer scopes every query with `WHERE provider_id = :providerId`,
but that is a convention a developer must remember on *every* query forever. One
forgotten filter, one `createQueryBuilder` without the `where`, or one SQL
injection that strips a clause, and one tenant can read another's PII. In a
compliance-adjacent system that is the worst-case failure.

TypeORM has no global query filter (EF Core's `HasQueryFilter`), so the
app-layer filter cannot be enforced centrally in code. We want a backstop that
lives in the database, below the application, that no application bug can
bypass.

## Decision

Enable **PostgreSQL Row-Level Security** on the tenant-owned tables, with a
policy keyed on a per-request session setting, enforced against a restricted
role.

- **Policy.** On `applications` and `compliance_findings`:
  `USING (provider_id = nullif(current_setting('app.provider_id', true), '')::uuid)`
  and the same `WITH CHECK`. An unset or blank setting becomes `NULL`, which
  matches no row and fails every write check — the default is **deny**
  (fail-closed), not "see everything".
- **Restricted role.** The app authenticates to Postgres as the owner, which is
  a superuser and therefore *bypasses* RLS. So each tenant request runs inside a
  transaction that first drops privileges and binds the tenant:

  ```sql
  SET LOCAL ROLE enroldesk_app;                       -- NOSUPERUSER NOBYPASSRLS
  SELECT set_config('app.provider_id', $providerId, true);
  ```

  `enroldesk_app` is a `NOLOGIN` cluster role the owner is a member of, so the
  app `SET ROLE`s into it rather than opening a second connection — no extra DB
  user or password to manage or commit. Within that transaction RLS applies.
- **`SET LOCAL`.** Both the role and the GUC are scoped to the transaction, so a
  pooled connection can never carry one tenant's binding into the next request.
- **Request wiring.** `TenantTransactionInterceptor` opens the transaction and
  binds the tenant; `TenantContext` (an `AsyncLocalStorage`) carries the
  transactional `EntityManager` so every query a service runs via
  `tenant.scoped(repo)` executes on that connection. This is the request-scoped
  `DbContext` idea: `AsyncLocal<DbContext>` plus an ambient `TransactionScope`.
- **`FORCE ROW LEVEL SECURITY`** so the policy also applies to the table owner —
  defence in depth if the owner is ever made non-superuser.

## Consequences

- Tenant isolation is enforced by the database. `rls.e2e-spec.ts` proves it by
  talking to Postgres directly: an unscoped `SELECT count(*) FROM applications`
  returns only the bound tenant's rows, an unbound connection sees nothing, and
  a cross-tenant `INSERT`/`UPDATE` is refused.
- The app-layer `WHERE provider_id` filters stay. They are now defence in depth
  (and keep query plans using the tenant index), not the only line of defence.
- Reads and writes on tenant tables **must** go through a tenant transaction. A
  query issued outside one (as the superuser owner) bypasses RLS and would rely
  on the app-layer filter alone.
- **The staff assistant is the one deliberate exception.** Its SSE endpoint can
  stay open across long LLM turns; wrapping that whole stream in one database
  transaction would pin a connection for its duration. The assistant is
  read-only and already filters by `provider_id` at the app layer, so it keeps
  that app-layer scoping and is not wrapped in the RLS transaction. If it ever
  writes, this must be revisited.
- The restricted role is cluster-level and shared by the dev and test databases,
  so the `down()` migration leaves the empty `NOLOGIN` role in place rather than
  failing to drop a role another database still references.

## Alternatives considered

- **App-layer filtering only.** The status quo before this ADR. Rejected as the
  sole mechanism: one forgotten `WHERE` leaks PII, and nothing structural stops
  it.
- **A separate low-privilege DB user for the app (own connection string).** The
  textbook setup, and stronger (the app can never escalate to superuser). But it
  adds a second credential to manage, store, and wire through CI/compose. We got
  the same runtime enforcement with `SET LOCAL ROLE` from the existing owner
  connection; migrating to a dedicated login role later is a config change, not
  a redesign.
- **Schema-per-tenant or database-per-tenant.** Strong isolation, but heavy
  operationally (migrations × N schemas, connection management) and overkill at
  this scale. A shared schema with RLS is the standard middle ground.
- **`typeorm-transactional` / cls-hooked.** A library that patches TypeORM so
  `@InjectRepository` repos transparently join an ambient transaction. We got the
  needed behaviour with ~40 lines of `AsyncLocalStorage` and no new dependency.
