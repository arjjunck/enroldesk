# 1. Record architecture decisions

Date: 2026-12-10

## Status

Accepted

## Context

As EnrolDesk grows we make decisions that are expensive to reverse later:
which ORM, how multi-tenancy works, how the compliance agent is allowed to
act. Six months from now, "why did we do it this way?" is a real question, and
the answer is usually lost in chat history or in someone's head.

We want a lightweight, durable record of significant decisions that lives in
the repo next to the code it affects, is reviewed through the normal pull
request process, and is cheap enough to write that we actually write them.

## Decision

We will use **Architecture Decision Records (ADRs)**, one Markdown file per
decision in `docs/adr/`, numbered sequentially (`0001-...`, `0002-...`).

Each ADR follows Michael Nygard's template:

- **Context** — the forces at play, the problem, the constraints.
- **Decision** — what we chose, in active voice ("We will ...").
- **Consequences** — what becomes easier and what becomes harder as a result.
- **Alternatives** — what else we considered and why we didn't pick it.

ADRs are immutable once accepted. If a later decision changes an earlier one,
we write a new ADR and mark the old one `Superseded by ADR-NNNN` rather than
editing history.

## Consequences

- New engineers can read `docs/adr/` in order and understand how the system got
  to its current shape.
- Decisions are debated in PR review, where the reasoning is captured.
- There is a small, ongoing cost: significant changes should come with an ADR.
  We accept that cost for decisions that are hard to reverse; routine changes
  don't need one.

## Alternatives considered

- **A wiki / Notion page.** Drifts out of sync with the code, isn't reviewed
  with the change, and isn't available offline or in `git blame`.
- **Comments in code.** Good for local "why", but can't capture a
  cross-cutting decision or the options we rejected.
- **Nothing.** The default. The reasoning evaporates and gets re-litigated.
