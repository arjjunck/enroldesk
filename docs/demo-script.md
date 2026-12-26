# EnrolDesk — demo script

A ~10-minute walkthrough that shows the whole system working end to end:
multi-tenancy with RLS, the compliance pipeline (rules + LLM + external
adapters), the async event path, and the audit trail. Written for header-mode
auth (local dev); OIDC mode is noted where it differs.

## 0. Prerequisites

```bash
docker compose up -d        # Postgres (:5435) + Redis (:6379)
```

```bash
cd api && cp .env.example .env   # set REDIS_URL=redis://localhost:6379 to enable async
npm ci && npm run migration:run && npm run start:dev   # API on :4000
```

```bash
cd web && npm ci && npm run dev   # Web on :3000
```

Two env toggles to call out during the demo:

- `REDIS_URL` set → outbox relay + worker run (async compliance). Unset → events
  still recorded, synchronous endpoint still works. _Graceful degradation._
- `ANTHROPIC_API_KEY` set → the LLM agent contributes `llm_concern` findings.
  Unset → `llmEnabled: false`; rules + external adapters still run.

A provider id is needed on every request. Use the seeded default:

```bash
export PROVIDER=00000000-0000-4000-8000-000000000001
```

## 1. Tenancy & RLS (the backstop)

Create an application for our tenant:

```bash
curl -s -X POST localhost:4000/applications -H "X-Provider-Id: $PROVIDER" \
  -H 'content-type: application/json' -d '{
    "firstName":"Maria","lastName":"Lopez","dateOfBirth":"1985-04-12",
    "phone":"+15125550123","addressLine1":"100 Main St","city":"Austin",
    "state":"TX","zipCode":"78701","eligibilityProgram":"snap"}'
```

Talking point: the request runs inside a tenant transaction that drops to the
`enroldesk_app` role and binds `app.provider_id`, so Postgres RLS filters every
row — even a bug in a WHERE clause can't leak another provider's data (ADR
0005). To show it: omit the header → **400**; use a different provider id →
you won't see Maria.

## 2. Compliance pipeline (AI flags, humans decide)

Create a deliberately interesting applicant — a minor, income program, with a
CA ZIP on a TX application — then run the check:

```bash
ID=$(curl -s -X POST localhost:4000/applications -H "X-Provider-Id: $PROVIDER" \
  -H 'content-type: application/json' -d '{
    "firstName":"Sam","lastName":"Rivera","dateOfBirth":"2015-06-01",
    "phone":"+15125550124","addressLine1":"5 Oak St","city":"Austin",
    "state":"CA","zipCode":"78701","eligibilityProgram":"income"}' | jq -r .id)

curl -s -X POST localhost:4000/applications/$ID/compliance-check \
  -H "X-Provider-Id: $PROVIDER" | jq '{llmEnabled, codes: [.findings[].code]}'
```

Expect `under_18`, `eligibility_unverified`, `zip_state_mismatch`. Talking
points:

- Three sources, one advisory shape: deterministic rules, the LLM agent
  (`llm_concern`, when enabled), and external adapters (next step).
- The application's `status` never changes — the platform flags, a human
  decides. Re-running replaces findings (idempotent).

## 3. Third-party adapters + resilience

A MEDICAID applicant trips the (mock) external eligibility verifier:

```bash
ID=$(curl -s -X POST localhost:4000/applications -H "X-Provider-Id: $PROVIDER" \
  -H 'content-type: application/json' -d '{
    "firstName":"Dana","lastName":"Kim","dateOfBirth":"1979-02-02",
    "phone":"+15125550125","addressLine1":"9 Elm St","city":"Austin",
    "state":"TX","zipCode":"78701","eligibilityProgram":"medicaid"}' | jq -r .id)

curl -s -X POST localhost:4000/applications/$ID/compliance-check \
  -H "X-Provider-Id: $PROVIDER" | jq '[.findings[] | {code, source}]'
```

Expect an `external_eligibility_denied` finding with `source: "external"`.
Talking points: adapters sit behind ports (swap mock → real HTTP with a one-line
binding change) and each behind a circuit breaker (timeout + retry + fast-fail).
If the dependency were down, you'd get an advisory `external_check_unavailable`
instead of a failed run (ADR 0009).

## 4. The async event path (with REDIS_URL set)

Create an application and **don't** call the compliance endpoint:

```bash
ID=$(curl -s -X POST localhost:4000/applications -H "X-Provider-Id: $PROVIDER" \
  -H 'content-type: application/json' -d '{
    "firstName":"Lee","lastName":"Park","dateOfBirth":"1990-03-03",
    "phone":"+15125550126","addressLine1":"2 Pine St","city":"Austin",
    "state":"TX","zipCode":"90001","eligibilityProgram":"snap"}' | jq -r .id)

sleep 2   # the outbox relay (1s poll) enqueues; the worker runs the check

curl -s localhost:4000/applications/$ID/compliance-findings \
  -H "X-Provider-Id: $PROVIDER" | jq '[.[].code]'
```

Findings appear without an explicit check call. Talking points: creating the
application wrote an `application.created` row in the **same transaction** (the
transactional outbox — no lost/phantom events). The relay publishes it to
BullMQ; the worker runs the compliance check in the same tenant RLS boundary.
Failed jobs retry with backoff and land in the dead-letter (failed) set (ADR
0008).

## 5. Audit trail

Every sensitive action wrote a PII-free audit row (actor, action, resource,
status). Show it from the DB:

```bash
docker exec enroldesk-db psql -U enroldesk -d enroldesk -c \
  "select action, resource_type, status_code, created_at from audit_events order by created_at desc limit 5;"
```

Talking point: the audit write is durable before the response returns, and the
table carries the same RLS policy, so the log is itself tenant-isolated (ADR
0007).

## 6. Web UI

Open `http://localhost:3000/applications` to show the same data through the
Next.js app (API types generated from the OpenAPI schema). Create one via the
form; open its detail page to see findings.

## Reset

```bash
docker exec enroldesk-db psql -U enroldesk -d enroldesk -c 'TRUNCATE applications CASCADE; TRUNCATE outbox_events; TRUNCATE audit_events;'
```
