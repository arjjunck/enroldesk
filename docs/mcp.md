# EnrolDesk MCP server

A [Model Context Protocol](https://modelcontextprotocol.io) server that lets MCP
clients (Claude Desktop, IDE assistants, other agents) work with EnrolDesk. It
is a thin adapter over the REST API — see
[ADR 0004](adr/0004-mcp-server-adapter.md) for the design and the reasoning.

## Tools

| Tool | What it does |
|---|---|
| `search_applications` | List applications (newest first), optional status filter. Returns **de-identified** summaries. |
| `get_application` | One application by id, **de-identified** (age, state, ZIP prefix, program, status). |
| `list_findings` | Stored compliance findings for an application id. |
| `run_compliance_check` | Run deterministic rules + the LLM agent. Advisory findings only — **never** changes status. |

No tool returns applicant PII (names, emails, DOB, full ZIP/street), and no tool
approves or rejects — AI assists, humans decide.

## Run it

The server talks to a running API over HTTP. Start the API first (`npm run
start:dev` in `api/`, Postgres up on `:5435`), then:

```bash
cd api && npm run mcp
```

Configure with `ENROLDESK_API_URL` (default `http://localhost:4000`) and
`ENROLDESK_PROVIDER_ID` — the tenant this server acts for, sent as `X-Provider-Id`
on every request (default: the seeded default provider). The API is multi-tenant,
so the server only ever sees that one provider's data.
`run_compliance_check` and the LLM-backed findings need `ANTHROPIC_API_KEY` set
for the API process; without it the deterministic rules still run.

## Use from Claude Desktop

Build once (`npm run build` in `api/`), then add to
`claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "enroldesk": {
      "command": "node",
      "args": ["/absolute/path/to/enroldesk/api/dist/mcp/server.js"],
      "env": {
        "ENROLDESK_API_URL": "http://localhost:4000",
        "ENROLDESK_PROVIDER_ID": "00000000-0000-4000-8000-000000000001"
      }
    }
  }
}
```
