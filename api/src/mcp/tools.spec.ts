import { z } from 'zod';
import { EnrolDeskClient } from './enroldesk-client';
import { createMcpTools, type McpToolDef } from './tools';

function fakeClient(): jest.Mocked<
  Pick<
    EnrolDeskClient,
    | 'searchApplications'
    | 'getApplication'
    | 'listFindings'
    | 'runComplianceCheck'
  >
> {
  return {
    searchApplications: jest
      .fn()
      .mockResolvedValue({ applications: [], nextCursor: null }),
    getApplication: jest.fn().mockResolvedValue({ id: 'app-1' }),
    listFindings: jest.fn().mockResolvedValue({ findings: [] }),
    runComplianceCheck: jest.fn().mockResolvedValue({ findings: [] }),
  } as never;
}

function byName(tools: McpToolDef[], name: string): McpToolDef {
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
}

describe('createMcpTools', () => {
  it('exposes the four EnrolDesk tools (no approve/reject)', () => {
    const tools = createMcpTools(fakeClient() as unknown as EnrolDeskClient);
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_application',
      'list_findings',
      'run_compliance_check',
      'search_applications',
    ]);
  });

  it('delegates each tool to the matching client method', async () => {
    const client = fakeClient();
    const tools = createMcpTools(client as unknown as EnrolDeskClient);

    await byName(tools, 'search_applications').run({ status: 'submitted' });
    expect(client.searchApplications).toHaveBeenCalledWith({
      status: 'submitted',
    });

    await byName(tools, 'get_application').run({ id: 'app-1' });
    expect(client.getApplication).toHaveBeenCalledWith('app-1');

    await byName(tools, 'list_findings').run({ applicationId: 'app-1' });
    expect(client.listFindings).toHaveBeenCalledWith('app-1');

    await byName(tools, 'run_compliance_check').run({ applicationId: 'app-1' });
    expect(client.runComplianceCheck).toHaveBeenCalledWith('app-1');
  });

  it('validates input shapes (uuid required)', () => {
    const tools = createMcpTools(fakeClient() as unknown as EnrolDeskClient);
    const shape = byName(tools, 'get_application').inputShape;
    const schema = z.object(shape);
    expect(schema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
    expect(
      schema.safeParse({ id: '11111111-1111-4111-8111-111111111111' }).success,
    ).toBe(true);
  });
});
