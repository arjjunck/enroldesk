# 8. Event-driven processing via a transactional outbox + BullMQ

Date: 2026-12-25

## Status

Accepted

## Context

Some work shouldn't happen on the request path. Running the compliance check
synchronously inside `POST /applications` couples the applicant's submission to
an LLM round-trip and the duplicate-detection queries — slow, and a failure
there would fail the submission. We want creating an application to *trigger* a
compliance check without blocking on it.

The naive version — "save the application, then enqueue a job" — has a
dual-write bug: if the process dies between the DB commit and the enqueue, the
event is lost; if it enqueues then the transaction rolls back, the event is a
phantom. Two systems, no shared transaction.

## Decision

Use the **transactional outbox** pattern with **BullMQ (Redis)** for delivery.

- **Outbox write.** `OutboxService.emit` inserts an `outbox_events` row on the
  *active tenant manager*, so the event commits in the same transaction as the
  application insert. Either both land or neither does — no dual-write window.
  Payload is PII-free (ids + status), because events travel to a queue and
  possibly beyond.
- **Relay.** `OutboxRelay` polls unpublished rows (on the owner connection,
  across all tenants) and adds a BullMQ job per row, then marks it published.
  The job id is the outbox row id, so a crash between enqueue and mark just
  re-enqueues a de-duplicated job — **at-least-once** delivery.
- **Worker.** `ComplianceEventsWorker` consumes jobs and runs the check — but
  through the same `TenantTransactionRunner` the HTTP path uses, so it re-enters
  the tenant boundary (`SET LOCAL ROLE` + `app.provider_id`) and **RLS applies
  to background work exactly as to a request**. This is the reason the runner
  was extracted from the interceptor.
- **Graceful degradation.** Redis is optional. With `REDIS_URL` unset the outbox
  still records events (nothing lost); the relay and worker simply don't start,
  and the synchronous `POST /compliance-check` endpoint remains. Mirrors how the
  LLM degrades without an API key.

## Consequences

- Creating an application returns immediately; the compliance check runs
  asynchronously when Redis is configured.
- The outbox write is proven without Redis (`events.e2e` Part A). The full
  relay→worker loop is proven against a real Redis, gated on `REDIS_TEST_URL`
  (Part B) — CI sets it via a Redis service; locally, `docker compose up` +
  `REDIS_URL`.
- At-least-once means the compliance check must be idempotent. It already is: a
  re-run replaces that application's findings (delete-then-insert keyed by
  application + provider).
- The outbox table grows; published rows can be pruned on a schedule (deferred).
- A second piece of infrastructure (Redis) to run and, in production, operate.

## Alternatives considered

- **Direct enqueue after save (no outbox).** Simplest, but the dual-write bug
  above makes it unsafe for work that must not be lost.
- **Postgres `LISTEN/NOTIFY`.** No extra infrastructure, but notifications are
  fire-and-forget (lost if no listener is connected) and lack retries,
  backoff, and visibility — which BullMQ gives us.
- **BullMQ's native Postgres backend (v6).** Would avoid Redis entirely, but
  it's new and the roadmap's learning goal is explicitly Redis + BullMQ, the
  conventional production setup.
- **Run the check synchronously (status quo).** Fine at this scale, but doesn't
  teach event-driven decoupling and ties submission latency to the LLM.
