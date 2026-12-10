# Spec: <feature name>

> Copy this file to `docs/specs/NNNN-short-name.md` and fill it in before
> writing code. A spec is cheap to change; a migration or a shipped API is not.
> Keep it short — a page is plenty. Delete guidance lines as you go.

- **Status:** draft | approved | implemented
- **Author:** <name>
- **Date:** <YYYY-MM-DD>
- **Related:** <ADRs, issues, PRs, the roadmap milestone>

## 1. Problem & context

What are we solving and for whom? One paragraph. Link the roadmap milestone.
Who is the user (staff reviewer? applicant? another service?) and what can't
they do today?

## 2. Goals / non-goals

- **Goals:** the outcomes this change must deliver.
- **Non-goals:** what is explicitly out of scope, so review stays focused.

## 3. Product rules

The behaviour in plain language, including edge cases. For EnrolDesk, call out
any eligibility/compliance rule touched and confirm it respects the guardrails:
**no automated approve/reject**, one benefit per household, adult applicant,
no duplicate subscribers. If a rule is ambiguous, flag it for a human here.

## 4. API design

New or changed endpoints. For each: method + path, request shape, success
response + status, and the error cases (status + which consistent error
`message`s). Note OpenAPI/`@ApiProperty` additions. Remember the web app
regenerates its types from this contract.

| Method | Path | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| | | | | |

## 5. Data model & migration

Entity/column changes, types, defaults, nullability, enums, and **indexes**
(with the query they serve). Describe the migration: what the up/down does, and
whether it is safe on a table with data (locks, backfills, defaults). Reminder:
schema changes only through a reviewed migration — read the generated SQL.

## 6. Validation

The DTO rules (class-validator) the API enforces, and the matching client-side
Zod rules in the web form. The API is the source of truth and always
re-validates — the client rules are for UX only.

## 7. Security & privacy

- PII touched (names, DOB, phone, email, address) — confirm it stays out of
  logs, URLs, and third-party calls.
- AuthZ: who may call this? Any multi-tenancy / RLS (per-provider) implications?
- Any new external call or secret? How is the secret provided (`.env.example`
  updated)?

## 8. Observability

New log lines (with request id, PII redacted), metrics, or error cases worth a
distinct `error`/`message`.

## 9. Test plan

Which tier covers what (see the pyramid in `AGENTS.md`):

- **Unit:** …
- **API e2e:** … (status codes, error shape, validation, pagination)
- **Web component / e2e:** … (only the critical journey, if any)

## 10. Rollout & open questions

Order of operations (migrate before deploy?), any feature flag, how to verify in
practice, and the questions still unresolved.
