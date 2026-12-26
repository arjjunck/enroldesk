# 7. Append-only audit log of sensitive actions

Date: 2026-12-25

## Status

Accepted

## Context

EnrolDesk is compliance-adjacent: it needs to answer "who did what, to whose
record, when" — who viewed an applicant, who ran a compliance check. Milestone
4.3 gave us a real user identity (the token principal); this milestone records
what that user does.

Constraints:

- **No PII in the log** (CLAUDE.md: applicant fields are PII and never go in
  logs). The log stores surrogate ids and action names, never applicant data.
- It must not become noise — not every request, only sensitive actions.
- Writing the log must never break the request it describes.

## Decision

An append-only `audit_events` table plus a `@Audit(action, resourceType)`
decorator and an `AuditInterceptor`.

- **Opt-in per route.** Only routes marked `@Audit(...)` are recorded, so the
  log is a deliberate, reviewable list (application.create, application.read,
  compliance.run, compliance.read) rather than a firehose.
- **What's stored:** provider, actor (`sub` + email from the principal), action,
  resource type + id, HTTP method, and status code. No request bodies, no query
  strings, no applicant fields.
- **Success and failure both recorded**, with the status code, so a denied or
  failed attempt still leaves a trace.
- **Written before the response is sent.** The interceptor awaits the insert as
  part of the stream rather than firing-and-forgetting, so the row is durable
  and there is no race with connection shutdown. `AuditService` swallows (and
  logs) insert errors so auditing can never fail the underlying request.
- **Outermost interceptor**, so it runs after the tenant RLS transaction has
  committed, and it writes on the owner connection (outside that transaction) —
  the audit row survives even if the request's own transaction rolled back.
- **Tenant-scoped with RLS**, like every other tenant table, so a future
  tenant-facing "activity log" read is isolated by default. The writer inserts
  as the owner (RLS bypassed) and always sets the correct `provider_id`.

## Consequences

- There is a queryable, PII-free trail of sensitive actions keyed by tenant,
  actor and resource, indexed on `(provider_id, created_at DESC)`.
- Audited reads cost a second write per request. Acceptable for the sensitive
  routes chosen; we did not audit list endpoints.
- The status code is read from the response object; it reflects the handler's
  status (e.g. 201 for create) on success and the exception's status on failure.
- The log is append-only by convention (no update/delete paths). Enforcing
  immutability at the database level (revoking UPDATE/DELETE, or a trigger) is a
  possible hardening step, deferred.

## Alternatives considered

- **Structured application logs (pino) only.** We already log requests. But logs
  are for operators, rotate away, aren't queryable by tenant/resource, and mixing
  an audit trail into them risks leaking PII. A dedicated table is queryable and
  retained on purpose.
- **Database triggers writing audit rows.** Captures every change including
  out-of-band SQL, but can't see the HTTP actor/roles, is harder to test, and
  couples the trail to table structure. We want the *actor's* intent, which
  lives at the request layer.
- **A CDC/outbox stream to an external audit sink.** Appropriate at scale; far
  too much infrastructure for this milestone. The table can feed such a stream
  later.
