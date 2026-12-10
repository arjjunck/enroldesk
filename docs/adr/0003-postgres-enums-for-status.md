# 3. Use PostgreSQL enums for application status and eligibility program

Date: 2026-12-10

> **Note for Arjun:** writing ADR 0003 is your Milestone 1.4 exercise. This is a
> complete draft so the prototype documentation isn't left with a hole — but
> write your own version from scratch (don't peek), then diff it against this
> one and we'll review the differences. The point is to practise making and
> defending the call, not to read the answer.

## Status

Accepted

## Context

Two columns on `applications` have a small, fixed set of allowed values:

- `status`: `submitted`, `in_review`, `approved`, `rejected` (and later
  `needs_attention`).
- `eligibility_program`: `snap`, `medicaid`, `ssi`, `fpha`, `veterans_pension`,
  `income`.

We want the database itself to reject invalid values (defence in depth behind
the DTO validation), the set of values to be legible in the schema, and the
TypeScript enum to stay aligned with the column. The value sets change rarely
and only through a deliberate code + migration change.

## Decision

We will model both columns as **native PostgreSQL `ENUM` types**, defined in
migrations and mirrored by TypeScript `enum`s in `application.entity.ts`.

```sql
CREATE TYPE applications_status_enum AS ENUM
  ('submitted','in_review','approved','rejected');
```

Adding a value is a migration (`ALTER TYPE ... ADD VALUE ...`), which is exactly
the deliberate, reviewed step we want for a change this significant.

## Consequences

- **Invalid values are impossible at the database level**, independent of the
  application. A bad `INSERT` from any client fails.
- The allowed set is self-documenting in `\d applications`.
- Enum values are stored compactly (a 4-byte OID reference), and equality is
  fast.
- **Adding a value needs a migration**, and in older PostgreSQL `ALTER TYPE ...
  ADD VALUE` couldn't run inside a transaction block. We accept this friction —
  status values changing is a real domain event, not a data edit.
- **Removing or renaming a value is awkward** (no `DROP VALUE`; a rename needs a
  new type + column swap). We treat the value set as append-mostly.

## Alternatives considered

- **`varchar` + a `CHECK` constraint.** Easy to change (edit the constraint),
  but the allowed set lives in a constraint expression rather than a named type,
  and it's slightly larger to store. Reasonable; we preferred the named type for
  legibility and the compact storage.
- **A lookup/reference table + foreign key.** The most flexible — values become
  data you can add without a schema migration, and you can attach metadata
  (labels, ordering, active flag). But it's heavier (a join or a cached lookup
  for every status label) and overkill for a set that changes about once a year
  and is also hard-coded in the app enum and the compliance rules anyway. We'd
  revisit this if statuses became user-configurable per provider.
- **An app-only TypeScript enum with a plain `varchar` column.** Rejected: the
  database would accept any string, so a bug or a rogue client could write
  `aproved` and we'd only find out later.
