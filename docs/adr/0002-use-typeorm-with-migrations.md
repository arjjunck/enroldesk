# 2. Use TypeORM with explicit migrations

Date: 2026-12-10

## Status

Accepted

## Context

EnrolDesk is a TypeScript/NestJS app on PostgreSQL. We need a data-access
layer and a disciplined way to evolve the schema. Two things matter most:

1. **Schema changes must be safe and reviewable.** This is a compliance-adjacent
   system; an accidental `DROP COLUMN` in production is unacceptable. We need
   schema changes to be explicit, versioned, reviewed in PRs, and reversible.
2. **The team knows C#/.NET.** An Entity Framework-like model (entities,
   repositories, a DbContext, migrations generated from model diffs) is familiar
   and lowers the learning curve.

## Decision

We will use **TypeORM** with entities as the source of truth for the model and
**explicit, checked-in migrations** for every schema change. Specifically:

- `synchronize: false` **always**. TypeORM's `synchronize: true` auto-alters the
  database to match entities on boot — convenient in a toy, catastrophic in
  anything real (it will silently drop columns/tables to "match"). We never use
  it, not even in dev, so that dev and prod evolve through the same reviewed
  migrations.
- Migrations are generated from entity diffs (`npm run migration:generate`),
  **read by a human**, then run (`npm run migration:run`). Generated SQL is
  reviewed like any other code.
- A migration that has run anywhere shared is **immutable**. To change the
  schema again we write a *new* migration. Editing an already-applied migration
  means dev/CI/prod databases silently disagree about what the schema is.
- The TypeORM CLI uses a standalone `data-source.ts` pointed at compiled JS
  (`dist/**`), separate from the NestJS runtime wiring, so migrations can run in
  CI and scripts without booting the app.

This mirrors EF Core: entities ≈ model classes, the repository ≈ `DbSet<T>`,
`DataSource` ≈ `DbContext`, and `migration:generate/run` ≈
`dotnet ef migrations add` / `database update`.

## Consequences

- Every schema change is a reviewable artifact with an up/down path.
- Zero-downtime changes follow the **expand → migrate → contract** pattern
  (add nullable column, backfill, switch reads/writes, then enforce NOT NULL and
  drop the old) — see Milestone 4.1.
- There is friction: you can't just change an entity and have the DB follow. You
  generate, read, and run a migration. That friction is the point.
- We depend on TypeORM's query builder for anything beyond simple finds (e.g.
  the keyset-pagination row-value comparison in `ApplicationsService.findAll`).

## Alternatives considered

- **Prisma.** Excellent DX and type safety, but its migration model and its own
  query engine are further from the EF Core mental model, and raw/row-value SQL
  (needed for keyset pagination) is less direct.
- **Drizzle.** Lightweight and SQL-first; a strong option, but the team's EF Core
  background makes TypeORM's repository/migration model the faster on-ramp.
- **Raw SQL + a thin query layer.** Maximum control, maximum boilerplate, and no
  generated migrations — too much undifferentiated work for this project.
- **`synchronize: true` in dev only.** Rejected: it trains the wrong habit and
  lets dev schema drift from the migration history that prod actually runs.
