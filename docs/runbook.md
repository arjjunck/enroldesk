# EnrolDesk — incident runbook

Operational playbooks for the failure modes the architecture actually has, plus
a worked post-incident write-up at the end. Phase 6 (hosted infra, Sentry,
CloudWatch) is out of scope, so "alerts" and "dashboards" below describe what
to watch once that lands; today the signals are logs and DB queries.

## Guiding principles

- **Findings are advisory.** No incident here can auto-approve or auto-reject an
  application — the worst case is delayed or missing _advisory_ signals, never a
  wrong decision made by the system.
- **Degrade, don't fail.** Most dependencies (Redis, the LLM, external adapters)
  are designed to be absent. Prefer restoring graceful degradation over forcing
  the dependency back synchronously.
- **Tenant isolation is non-negotiable.** Any incident that could cross tenant
  boundaries is sev-1 regardless of blast radius.

---

## 1. Redis is down / unreachable

**Symptoms:** worker/relay logs `Redis connection error`; new applications get
no async compliance findings; `outbox_events.published_at` stays NULL and the
backlog grows.

**Impact:** async compliance checks pause. The synchronous
`POST /compliance-check` endpoint is unaffected. No data loss — events sit in
the outbox.

**Immediate steps:**
1. Confirm scope: `docker exec enroldesk-redis redis-cli ping` (or the managed
   Redis health check).
2. Check backlog size:
   ```sql
   SELECT count(*) FROM outbox_events WHERE published_at IS NULL;
   ```
3. Restore Redis. The relay polls every 1s and will drain the backlog
   automatically — jobs are de-duplicated by `jobId` (the outbox row id), so a
   partial prior run can't double-process.

**If Redis will be down for a while:** nothing to do — the outbox is the buffer
by design. Optionally reassure staff that checks are queued, not lost.

**Do not:** manually set `published_at` to clear the backlog — that drops events
without running their checks.

---

## 2. Dead-letter (failed) jobs piling up

**Symptoms:** BullMQ `failed` set growing; worker logs `Compliance job … failed`.

**Impact:** specific applications didn't get their async check after 3 retries.

**Steps:**
1. Inspect a failed job's error (BullMQ UI, or `redis-cli`). Common causes: a
   transient DB error, or a bug in the compliance path.
2. For a transient cause: retry the failed jobs once the dependency is healthy.
3. For a code bug: fix forward, deploy, then retry the failed set.
4. Safety net regardless: the synchronous endpoint re-runs the check idempotently
   (`POST /applications/:id/compliance-check`), so staff are never blocked.

---

## 3. LLM provider (Anthropic) errors or slow

**Symptoms:** compliance responses show `llmEnabled: true` but no `llm_concern`
findings, or checks are slow; agent logs show timeouts/errors.

**Impact:** advisory LLM findings missing. Deterministic rules and external
adapters still run.

**Steps:**
1. Confirm via the agent logs whether calls are failing or just empty.
2. If the provider is degraded, temporarily unset `ANTHROPIC_API_KEY` to skip
   the LLM cleanly (`llmEnabled: false`) rather than making every check wait.
3. Restore the key when the provider recovers. No backfill is required for
   correctness, but re-running checks on recent applications will add the LLM
   findings if desired.

---

## 4. An external adapter (eligibility / duplicate) is down

**Symptoms:** findings include `external_check_unavailable`; circuit-breaker logs
`Circuit "…" opened`.

**Impact:** that specific external signal is skipped; the compliance run still
completes. This is the designed degradation.

**Steps:**
1. Confirm the breaker opened (fast-fail after 3 consecutive failures; it
   half-opens after a 30s cooldown and self-closes on recovery).
2. No action needed for correctness. If the dependency is down for an extended
   period, decide with the business whether to re-run affected checks once it's
   back (the finding tells you which applications were skipped).

---

## 5. Suspected tenant data leak (SEV-1)

**Symptoms:** a provider reports seeing another provider's data, or a query
returns rows across providers.

**Impact:** potential RLS failure — highest severity.

**Immediate steps:**
1. Verify RLS is enabled and forced on every table:
   ```sql
   SELECT relname, relrowsecurity, relforcerowsecurity
   FROM pg_class WHERE relname IN
     ('applications','compliance_findings','audit_events','outbox_events');
   ```
   All must be `t`/`t`.
2. Confirm the app connects via the restricted role path — look for
   `SET LOCAL ROLE enroldesk_app` in the transaction. A base connection with
   `BYPASSRLS` or superuser that skips `SET LOCAL ROLE` would defeat RLS.
3. If RLS is off anywhere, treat as a breach: restrict access, rotate nothing
   applicant-facing (no PII in logs), and re-apply the RLS migration.
4. Use `audit_events` to scope who accessed what.

---

## 6. DB connection pool exhaustion

**Symptoms:** requests hang or error with connection timeouts; both API and
worker contend for connections.

**Steps:**
1. Check active connections:
   ```sql
   SELECT count(*), state FROM pg_stat_activity GROUP BY state;
   ```
2. Short term: reduce worker concurrency (fewer jobs in flight) and/or restart
   the API to reclaim leaked connections.
3. Longer term (Phase 6): separate pools for API vs worker, and size them
   against the DB's `max_connections`.

---

## Worked example — post-incident write-up

> **Incident:** async compliance checks delayed ~40 min
> **Severity:** SEV-3 (degraded, no data loss, no wrong decisions)
> **Date:** 2026-12-20

**Summary.** A Redis restart during a deploy left the worker unable to connect
for ~40 minutes. New applications were created normally but their async
compliance checks did not run until Redis recovered.

**Timeline.**
- 14:02 — Deploy restarts the managed Redis; connection drops.
- 14:05 — Worker logs begin showing `Redis connection error` (no alert yet —
  Phase 6 work).
- 14:38 — An engineer notices new applications lack findings; checks the outbox
  backlog (1,184 unpublished rows).
- 14:41 — Redis confirmed healthy; the relay drains the backlog in ~90s.
- 14:43 — Backlog at 0; findings present for all affected applications.

**Impact.** ~1,200 applications had delayed (not missing) advisory findings for
~40 minutes. No application status changed. No tenant isolation impact. No PII
exposure.

**Why it wasn't worse.** The transactional outbox buffered every event, and
`jobId` de-duplication meant the drain couldn't double-run checks. The
synchronous endpoint remained available throughout.

**Root cause.** Redis was treated as always-available during deploys; the worker
has no alert on a rising outbox backlog.

**Action items.**
1. Add an alert on `count(outbox_events WHERE published_at IS NULL)` exceeding a
   threshold for > 5 min. _(owner: platform; Phase 6)_
2. Drain/scale Redis gracefully during deploys, or accept the buffered delay
   explicitly in the deploy runbook. _(owner: platform)_
3. Add a `/health` signal that surfaces outbox backlog depth. _(owner: api)_

**What went well.** Graceful degradation worked exactly as designed — the
incident was a delay, not an outage, and required no data repair.
