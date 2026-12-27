# 9. Third-party adapters behind ports, with resilience

Date: 2026-12-25

## Status

Accepted

## Context

Compliance should also consult external systems: an **eligibility verifier**
(an external benefits authority) and a **duplicate registry** (a cross-
organization enrollment registry). These are slow, flaky, and owned by someone
else — the opposite of the in-house deterministic rules.

Two risks if we call them naively:

1. **Coupling.** If `ComplianceService` depends on a concrete HTTP client, it's
   hard to test, hard to run locally, and a provider swap touches the domain.
2. **Fragility.** A hanging or failing dependency would make every compliance
   run hang or fail — for a check whose output is merely advisory.

## Decision

**Ports & adapters (hexagonal).** The domain depends on two interfaces —
`EligibilityVerifier` and `DuplicateRegistry` (`src/external/ports.ts`) — bound
to concrete adapters by DI token in `ExternalModule`. Today those are
deterministic in-process mocks (`MockEligibilityVerifier`,
`MockDuplicateRegistry`); a real HTTP adapter is a one-line binding change and
touches nothing in `ComplianceService`. Adapters receive only the already
PII-minimised summary (age bucket, state, ZIP prefix, program) — no direct
identifiers leave the service (hard rule).

**Resilience per dependency.** Each external call goes through its own
`CircuitBreaker` (`src/external/resilience/circuit-breaker.ts`):

- **Timeout** per attempt, so a hung dependency can't stall a run.
- **Retry** with exponential backoff for transient blips.
- **Circuit breaker** — after N consecutive failures it opens and fast-fails for
  a cooldown, so a dependency that's truly down stops being hammered (and
  callers stop waiting out timeout × retries); a half-open trial probes recovery.

**Never fail the run.** `ExternalChecksService` catches every external failure
(including an open circuit) and degrades to an advisory
`EXTERNAL_CHECK_UNAVAILABLE` finding instead of throwing. External signals are
best-effort; findings are advisory; a human decides. A denied eligibility
verdict becomes `EXTERNAL_ELIGIBILITY_DENIED`, a registry hit becomes
`EXTERNAL_DUPLICATE`, each sourced `FindingSource.EXTERNAL`.

## Consequences

- The compliance pipeline now blends three sources — deterministic rules, the
  LLM agent, and external adapters — all mapped to the same advisory
  `ComplianceFinding` shape.
- Mocks are benign by default (SNAP verifies, registry returns no match), so a
  standard applicant yields no external findings and existing behaviour (and the
  eval, which runs the rules directly) is unchanged. The denial and failure
  paths are covered by unit tests and one e2e (a MEDICAID applicant).
- The circuit breaker is in-process state on a singleton: fine for one instance,
  but multiple API instances each keep their own breaker. A shared breaker
  (Redis) is a later option if needed.
- New finding codes and a new source required an enum-extension migration;
  Postgres can't drop enum values, so its down() is a no-op.

## Alternatives considered

- **Call providers directly from ComplianceService.** Less code now, but couples
  the domain to a transport and makes local/test runs need real endpoints.
- **A library (opossum, cockatiel) for the breaker.** Reasonable in production,
  but a ~100-line breaker is more teachable and avoids a dependency for a
  learning project; the port boundary means we can adopt one later without
  touching the domain.
- **Fail the run on external error.** Rejected — the checks are advisory, and a
  flaky third party must not block an applicant's compliance result.
