# 4. Expose EnrolDesk to MCP clients as an adapter over the REST API

Date: 2026-12-10

## Status

Accepted

## Context

Phase 3 milestone 3.6 adds a [Model Context Protocol](https://modelcontextprotocol.io)
server so MCP clients (Claude Desktop, IDE assistants, other agents) can work
with EnrolDesk: find applications, read compliance findings, and run a
compliance check. MCP is the emerging standard for exposing tools to LLM
clients over a documented protocol (stdio or HTTP), analogous to how a
WCF/gRPC service exposes typed operations — the transport and the schema are
standardised, so any compliant client can connect without bespoke glue.

Two things make the design non-obvious:

1. **Where does the server get its data?** It could reach into the database
   directly (its own TypeORM `DataSource`), run in-process inside the Nest app,
   or call the existing REST API over HTTP.
2. **PII.** An MCP client is a third party, and the model behind it is another.
   Our hard rule is that applicant PII never leaves the system to a third party.
   `GET /applications` returns full applications (name, email, address) — handing
   those straight to an MCP client would breach the rule.

We also keep a standing hard rule that **no agent or tool may approve or reject
an application** — AI assists, humans decide.

## Decision

The MCP server is a **thin adapter over the public REST API**, run as a separate
stdio process (`npm run mcp` → `dist/mcp/server.js`). It talks to a running API
instance (`ENROLDESK_API_URL`, default `http://localhost:4000`) via `fetch`.

It exposes four tools:

| Tool | Backing endpoint | Notes |
|---|---|---|
| `search_applications` | `GET /applications` | **Minimised** to de-identified summaries |
| `get_application` | `GET /applications/:id` | **Minimised** |
| `list_findings` | `GET /applications/:id/compliance-findings` | Already PII-free, passed through |
| `run_compliance_check` | `POST /applications/:id/compliance-check` | Advisory findings only; never changes status |

**PII minimisation happens in the adapter.** `EnrolDeskClient` fetches full
applications from the API and immediately reduces them to
`{ id, ageYears, state, zipPrefix, eligibilityProgram, status, hasEmail,
createdAt }` before any data crosses the MCP boundary — the same de-identified
shape the staff assistant uses. The MCP client never sees names, emails, phone
numbers, dates of birth, or full ZIP/street.

The MCP SDK (`@modelcontextprotocol/sdk`) is ESM-only and the API compiles to
CommonJS, so `server.ts` loads the SDK with dynamic `import()` inside an async
`main()` rather than a static import. Tool definitions live in a pure,
framework-free `tools.ts` (name, description, Zod input shape, handler) that is
unit-tested without the SDK or a network; `server.ts` only wires them to
`registerTool` and the stdio transport.

## Consequences

- **The hard rules hold at the new boundary.** Minimisation is applied in one
  place (`minimiseApplication`), and there is no approve/reject tool — the only
  mutating tool, `run_compliance_check`, produces advisory findings and leaves
  status untouched.
- **No logic duplication.** The server reuses all API validation, pagination,
  the compliance pipeline, and auth posture; it owns only HTTP calls and
  minimisation. If a rule changes in the API, the MCP surface follows for free.
- **Testable without a process or a socket.** `tools.ts` and `EnrolDeskClient`
  are plain units tested with a fake `fetch`; we assert both delegation and that
  no PII appears in serialized output.
- **Operational coupling.** The MCP server needs a reachable API instance and
  carries one extra network hop per call. For a staff-facing tool this latency
  is irrelevant, and the decoupling is worth it.
- **Auth is deferred.** Today the server calls the API unauthenticated (the API
  has no auth yet — Phase 5). When the API gains auth, the adapter forwards a
  token from its environment; no tool shape changes.

## Alternatives considered

- **Direct database access from the MCP server.** Fastest and no API dependency,
  but it would duplicate the entity model, the compliance pipeline, and —
  critically — the PII-minimisation logic, with a real risk of the two copies
  drifting. Reaching around the API also skips its validation. Rejected.
- **In-process MCP endpoint inside the Nest app** (e.g. an HTTP/SSE MCP transport
  mounted on a controller). Avoids the extra hop and shares the DI container, but
  couples the MCP lifecycle to the web server, complicates the stdio story that
  desktop clients expect, and still needs the same minimisation step. A
  reasonable future option if we want a hosted HTTP MCP endpoint; for a
  developer-run stdio tool the standalone adapter is simpler.
- **Exposing full applications and trusting the client.** Rejected outright —
  it breaks the PII hard rule regardless of who the client claims to be.
