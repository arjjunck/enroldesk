import { EnrolDeskClient, type FetchLike } from './enroldesk-client';
import { DEFAULT_PROVIDER_ID } from '../providers/provider.constants';
import { createMcpTools } from './tools';

/**
 * EnrolDesk MCP server (stdio). Exposes read tools plus run_compliance_check to
 * MCP clients (e.g. Claude Desktop). It is an adapter over the REST API, so it
 * reuses the API's behaviour and re-applies PII minimisation before returning
 * application data to a client.
 *
 * The MCP SDK is ESM-only; this file compiles to CommonJS, so we load the SDK
 * via dynamic import() inside an async main() rather than a static import.
 *
 * Run (after `npm run build`): `node dist/mcp/server.js`
 * Configure with ENROLDESK_API_URL (default localhost:4000) and
 * ENROLDESK_PROVIDER_ID (the tenant this server acts for; default provider).
 */
async function main(): Promise<void> {
  const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');
  const { StdioServerTransport } =
    await import('@modelcontextprotocol/sdk/server/stdio.js');

  const baseUrl = process.env.ENROLDESK_API_URL ?? 'http://localhost:4000';
  const providerId = process.env.ENROLDESK_PROVIDER_ID ?? DEFAULT_PROVIDER_ID;
  const client = new EnrolDeskClient(
    baseUrl,
    providerId,
    fetch as unknown as FetchLike,
  );

  const server = new McpServer({ name: 'enroldesk', version: '1.0.0' });

  for (const tool of createMcpTools(client)) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputShape },
      async (args: Record<string, unknown>) => {
        try {
          const result = await tool.run(args);
          return {
            content: [
              { type: 'text' as const, text: JSON.stringify(result, null, 2) },
            ],
          };
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: error instanceof Error ? error.message : String(error),
              },
            ],
          };
        }
      },
    );
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Stay alive on stdio; log to stderr so stdout stays clean for the protocol.
  process.stderr.write(`EnrolDesk MCP server connected (API: ${baseUrl})\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `EnrolDesk MCP server failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
