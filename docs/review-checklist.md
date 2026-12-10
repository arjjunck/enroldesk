# Code review checklist

Use this when reviewing a PR (your own or an agent's). It is ordered by what
catches the most/worst issues first. You do not need every box on every PR —
skip what a change doesn't touch — but the **guardrails** are never optional.

## Guardrails (blockers)

- [ ] No automated step approves or rejects an application; AI only flags.
- [ ] No real applicant data; PII stays out of logs, URLs, and third-party
      requests.
- [ ] No secrets committed; `*.env.example` updated for any new variable.
- [ ] No test / lint / validation weakened to make something pass.
- [ ] Every generated migration was read; its up/down SQL is correct and safe
      on a table with data.

## Correctness

- [ ] The change does what the spec/PR says; edge cases handled (empty, null,
      boundary, duplicate, concurrent).
- [ ] Business rules live in the service, not the controller or the component.
- [ ] Errors use the consistent response shape; the right status code is
      returned (400 vs 404 vs 409 vs 422 vs 500).
- [ ] No unhandled promise, swallowed error, or `any` papering over a type.

## Data & migrations

- [ ] Schema changes go through a migration (no `synchronize`); up and down
      both work.
- [ ] Indexes exist for the queries added/changed; no accidental full scan on a
      hot path.
- [ ] Nullability, defaults, and enums match the entity and the DTOs.

## API contract

- [ ] OpenAPI annotations (`@ApiProperty`, response types) are complete, so the
      web app's generated types are correct.
- [ ] Request DTOs validate with `class-validator` (whitelist on — unknown
      fields rejected); the API re-validates regardless of the client.
- [ ] Pagination/filtering uses the keyset cursor pattern, not offset, on large
      lists.

## Security & privacy

- [ ] AuthZ enforced for the caller; multi-tenancy / RLS respected where it
      applies.
- [ ] PII redaction covers any new sensitive field in logs.
- [ ] External calls time out and fail safe; secrets come from config, not code.

## Tests

- [ ] New/changed behaviour is covered at the lowest tier that catches the bug
      (unit → API e2e → web → browser e2e).
- [ ] Tests assert behaviour, not implementation; they fail if the behaviour
      regresses.
- [ ] `format`, `lint`, and all test suites pass; CI is green.

## Clarity & docs

- [ ] Names and structure read clearly; no dead code or stray `console.log`.
- [ ] The PR explains the *why*, not just the *what*.
- [ ] ADR added/updated for a significant decision; spec and `.env.example`
      kept in sync.
