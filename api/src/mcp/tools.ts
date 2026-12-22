import { z } from 'zod';
import { EnrolDeskClient } from './enroldesk-client';

/**
 * EnrolDesk MCP tools. Each has a raw Zod shape for input validation and a
 * handler returning a JSON-serialisable result. Read tools return de-identified
 * data; `run_compliance_check` produces advisory findings and never changes an
 * application's status (hard rule: no tool approves or rejects).
 */
export interface McpToolDef {
  name: string;
  description: string;
  inputShape: z.ZodRawShape;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

export function createMcpTools(client: EnrolDeskClient): McpToolDef[] {
  return [
    {
      name: 'search_applications',
      description:
        'List applications (newest first), optionally filtered by status. Returns de-identified summaries.',
      inputShape: {
        status: z
          .enum(['submitted', 'in_review', 'approved', 'rejected'])
          .optional(),
        limit: z.number().int().min(1).max(50).optional(),
        cursor: z.string().optional(),
      },
      run: (args) =>
        client.searchApplications(
          args as { status?: string; limit?: number; cursor?: string },
        ),
    },
    {
      name: 'get_application',
      description:
        'Get a single application by id as a de-identified summary (age, state, ZIP prefix, program, status).',
      inputShape: { id: z.string().uuid() },
      run: (args) => client.getApplication(String(args.id)),
    },
    {
      name: 'list_findings',
      description:
        'List stored compliance findings for an application id (code, severity, source, message).',
      inputShape: { applicationId: z.string().uuid() },
      run: (args) => client.listFindings(String(args.applicationId)),
    },
    {
      name: 'run_compliance_check',
      description:
        'Run the compliance check for an application: deterministic rules plus the LLM agent. Produces advisory findings only — it never approves or rejects.',
      inputShape: { applicationId: z.string().uuid() },
      run: (args) => client.runComplianceCheck(String(args.applicationId)),
    },
  ];
}
