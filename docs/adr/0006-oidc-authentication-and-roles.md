# 6. OIDC bearer tokens for authentication and roles

Date: 2026-12-25

## Status

Accepted

## Context

Milestones 4.1/4.2 made the data multi-tenant and enforced isolation in the
database. But until now the tenant was resolved from an `X-Provider-Id` header
that any client can set — fine as scaffolding, useless as security, and there
was no notion of *who* the user is or *what they may do*.

We need:

1. A trustworthy tenant identity the client cannot forge.
2. A user identity (for audit, Milestone 4.4).
3. Coarse authorization — some actions are staff-only. (Never applicant
   decisions: AI flags, humans decide, and that stays a hard rule.)

The team should not build a bespoke login/session system; identity is a solved
problem best delegated to an OIDC provider (Keycloak, Auth0, Entra, etc.).

## Decision

Authenticate requests with **OIDC access tokens (JWT)** verified on the API, and
authorize with a **`roles` claim**.

- **Token verification** (`AuthService`, using `jose`): RS256 against the
  provider's JWKS endpoint (`OIDC_JWKS_URL`) in production; issuer and audience
  checked on every token. Claims map to a principal: `provider_id` → tenant,
  `sub` → user id, `email`, `roles` → authorization.
- **Two modes**, selected by `AUTH_MODE`:
  - `oidc` — require a `Bearer` token (production).
  - `header` — keep the `X-Provider-Id` header and synthesise a dev principal
    with staff+admin roles. **Local dev and tests only.** This keeps the inner
    loop fast and lets the existing e2e suite run without minting tokens.
  Everything downstream of `TenantGuard` is identical in both modes, so the
  choice is purely how identity enters the system.
- **A dev HS256 secret** (`AUTH_DEV_SECRET`) lets us run the oidc path in tests
  without standing up an IdP: tests sign their own tokens. Production always
  uses JWKS/RS256.
- **Roles** via `@Roles(...)` + `RolesGuard`. A route with no `@Roles()` is open
  to any authenticated tenant user; `@Roles('staff','admin')` gates the
  compliance-check trigger. Reading findings stays open.
- `AuthConfig` is provided through a `useFactory` that reads the environment at
  module-init time, *not* via `ConfigService`. `ConfigModule.forRoot()`
  snapshots `process.env` when `app.module.ts` is first imported — before a test
  can flip `AUTH_MODE` — so reading auth config that way would pin every test
  app to the first mode seen. The factory runs per app init and reflects the
  current environment.

## Consequences

- The tenant is now asserted by a signed token, not a spoofable header. A client
  cannot read another tenant's data by changing a header — and even a forged
  `provider_id` would still hit RLS (4.2) as a second line of defence.
- `@CurrentUser()` exposes the principal, ready for the 4.4 audit log to record
  who did what.
- Tests and local dev stay simple (`header` mode); CI exercises the real token
  path through the HS256 dev secret. The RS256/JWKS production path is covered by
  unit tests that assert issuer/audience/expiry/signature handling.
- An operator must wire a real IdP for production (`AUTH_MODE=oidc`,
  `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`) and configure the IdP to emit
  the `provider_id` and `roles` claims — a non-trivial integration deferred to
  deployment.

## Alternatives considered

- **Session cookies + a local user table.** Full control, but reinvents
  password storage, reset flows, and MFA — exactly what an IdP does better.
- **Auth.js (NextAuth) owning sessions, API trusts a shared secret.** Good for
  the web app's own session, but the API still needs to verify a token per
  request; standard OIDC bearer verification is framework-agnostic and also
  serves the MCP server and other non-browser clients.
- **Opaque tokens + introspection.** A network call per request to the IdP.
  JWTs verify locally against cached JWKS — faster and no hard dependency on the
  IdP being reachable on every request.
- **Gateway/sidecar does auth, app trusts headers.** Viable in a mesh, but
  pushes a hard trust boundary onto infra we don't have yet; verifying in the
  app is self-contained and testable now.
