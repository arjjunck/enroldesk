import { Repository } from 'typeorm';
import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from '../applications/application.entity';
import {
  ComplianceFinding,
  FindingCode,
  FindingSeverity,
  FindingSource,
} from '../compliance/compliance-finding.entity';
import type { ChatTool } from '../llm/llm-client.interface';
import { createAssistantTools } from './assistant.tools';

const NOW = new Date('2026-01-01T00:00:00Z');
const PROVIDER = '00000000-0000-4000-8000-00000000000a';

function makeApplication(overrides: Partial<Application> = {}): Application {
  return {
    id: 'app-1',
    providerId: PROVIDER,
    firstName: 'Maria',
    lastName: 'Lopez',
    dateOfBirth: '1985-04-12',
    email: 'maria@example.com',
    phone: '+15125550123',
    addressLine1: '100 Main St',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    eligibilityProgram: EligibilityProgram.SNAP,
    status: ApplicationStatus.SUBMITTED,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function toolByName(tools: ChatTool[], name: string): ChatTool {
  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    throw new Error(`tool ${name} not found`);
  }
  return tool;
}

describe('createAssistantTools', () => {
  let cited: Set<string>;
  let applications: jest.Mocked<
    Pick<Repository<Application>, 'findOneBy' | 'createQueryBuilder'>
  >;
  let findings: jest.Mocked<Pick<Repository<ComplianceFinding>, 'find'>>;
  let tools: ChatTool[];

  beforeEach(() => {
    cited = new Set<string>();
    applications = {
      findOneBy: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as never;
    findings = { find: jest.fn() } as never;
    tools = createAssistantTools(
      applications as unknown as Repository<Application>,
      findings as unknown as Repository<ComplianceFinding>,
      cited,
      NOW,
      PROVIDER,
    );
  });

  it('exposes only read-only tools', () => {
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_application',
      'list_compliance_findings',
      'search_applications',
    ]);
  });

  it('get_application returns a de-identified summary and records a citation', async () => {
    applications.findOneBy.mockResolvedValue(makeApplication());
    const out = await toolByName(tools, 'get_application').run({ id: 'app-1' });

    // Scoped to the caller's provider.
    expect(applications.findOneBy).toHaveBeenCalledWith({
      id: 'app-1',
      providerId: PROVIDER,
    });
    expect(cited.has('app-1')).toBe(true);
    expect(out).not.toContain('Maria');
    expect(out).not.toContain('maria@example.com');
    const parsed = JSON.parse(out);
    expect(parsed).toMatchObject({
      applicationId: 'app-1',
      state: 'TX',
      zipPrefix: '787',
    });
  });

  it('get_application reports not_found without a citation', async () => {
    applications.findOneBy.mockResolvedValue(null);
    const out = await toolByName(tools, 'get_application').run({
      id: 'missing',
    });
    expect(JSON.parse(out)).toEqual({ error: 'not_found', id: 'missing' });
    expect(cited.size).toBe(0);
  });

  it('list_compliance_findings returns PII-free findings and records a citation', async () => {
    findings.find.mockResolvedValue([
      {
        id: 'f1',
        applicationId: 'app-1',
        code: FindingCode.UNDER_18,
        severity: FindingSeverity.WARNING,
        source: FindingSource.RULE,
        message: 'Applicant is under 18',
        data: null,
        promptVersion: null,
        createdAt: NOW,
      },
    ]);
    const out = await toolByName(tools, 'list_compliance_findings').run({
      applicationId: 'app-1',
    });

    expect(findings.find).toHaveBeenCalledWith({
      where: { applicationId: 'app-1', providerId: PROVIDER },
      order: { createdAt: 'ASC' },
    });
    expect(cited.has('app-1')).toBe(true);
    const parsed = JSON.parse(out);
    expect(parsed.findings).toHaveLength(1);
    expect(parsed.findings[0]).toMatchObject({
      code: 'under_18',
      severity: 'warning',
    });
  });

  it('search_applications returns de-identified summaries and records citations', async () => {
    const qb = {
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getMany: jest
        .fn()
        .mockResolvedValue([
          makeApplication(),
          makeApplication({ id: 'app-2' }),
        ]),
    };
    applications.createQueryBuilder.mockReturnValue(qb as never);

    const out = await toolByName(tools, 'search_applications').run({
      limit: 5,
    });

    expect(qb.take).toHaveBeenCalledWith(5);
    expect(qb.where).toHaveBeenCalledWith('a.provider_id = :providerId', {
      providerId: PROVIDER,
    });
    expect(cited.has('app-1')).toBe(true);
    expect(cited.has('app-2')).toBe(true);
    expect(out).not.toContain('Maria');
    expect(JSON.parse(out).count).toBe(2);
  });
});
