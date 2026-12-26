import {
  ageInYears,
  EnrolDeskClient,
  type FetchLike,
  minimiseApplication,
  type RawApplication,
} from './enroldesk-client';

const NOW = new Date('2026-01-01T00:00:00Z');

const rawApp: RawApplication & Record<string, unknown> = {
  id: 'app-1',
  firstName: 'Maria',
  lastName: 'Lopez',
  email: 'maria@example.com',
  phone: '+15125550123',
  addressLine1: '100 Main St',
  dateOfBirth: '1985-04-12',
  state: 'tx',
  zipCode: '78701-1234',
  eligibilityProgram: 'snap',
  status: 'submitted',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const TENANT = '00000000-0000-4000-8000-00000000000a';

interface Call {
  url: string;
  method: string;
  providerId?: string;
}

function fakeFetch(
  status: number,
  body: unknown,
  calls: Call[] = [],
): FetchLike {
  return (url, init) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      providerId: init?.headers?.['X-Provider-Id'],
    });
    return Promise.resolve({
      ok: status < 400,
      status,
      text: () => Promise.resolve(body == null ? '' : JSON.stringify(body)),
    });
  };
}

describe('ageInYears', () => {
  it('returns whole years and null for a bad date', () => {
    expect(ageInYears('1985-04-12', NOW)).toBe(40);
    expect(ageInYears('not-a-date', NOW)).toBeNull();
  });
});

describe('minimiseApplication', () => {
  it('drops all direct identifiers', () => {
    const min = minimiseApplication(rawApp, NOW);
    expect(min).toEqual({
      id: 'app-1',
      ageYears: 40,
      state: 'TX',
      zipPrefix: '787',
      eligibilityProgram: 'snap',
      status: 'submitted',
      hasEmail: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const serialized = JSON.stringify(min);
    for (const pii of [
      'Maria',
      'Lopez',
      'maria@example.com',
      '+15125550123',
      '100 Main St',
    ]) {
      expect(serialized).not.toContain(pii);
    }
  });
});

describe('EnrolDeskClient', () => {
  it('search minimises each application and preserves the cursor', async () => {
    const calls: Call[] = [];
    const client = new EnrolDeskClient(
      'http://api',
      TENANT,
      fakeFetch(200, { items: [rawApp], nextCursor: 'c1' }, calls),
      () => NOW,
    );

    const res = await client.searchApplications({
      status: 'submitted',
      limit: 5,
    });

    expect(calls[0].url).toBe(
      'http://api/applications?status=submitted&limit=5',
    );
    expect(calls[0].providerId).toBe(TENANT); // tenant header sent
    expect(res.nextCursor).toBe('c1');
    expect(res.applications[0].hasEmail).toBe(true);
    expect(JSON.stringify(res)).not.toContain('maria@example.com');
  });

  it('get minimises a single application', async () => {
    const client = new EnrolDeskClient(
      'http://api',
      TENANT,
      fakeFetch(200, rawApp),
      () => NOW,
    );
    const app = await client.getApplication('app-1');
    expect(app.zipPrefix).toBe('787');
    expect(app.state).toBe('TX');
  });

  it('runComplianceCheck POSTs and passes findings through', async () => {
    const calls: Call[] = [];
    const payload = { applicationId: 'app-1', llmEnabled: false, findings: [] };
    const client = new EnrolDeskClient(
      'http://api',
      TENANT,
      fakeFetch(200, payload, calls),
    );

    const res = await client.runComplianceCheck('app-1');

    expect(calls[0]).toEqual({
      url: 'http://api/applications/app-1/compliance-check',
      method: 'POST',
      providerId: TENANT,
    });
    expect(res).toEqual(payload);
  });

  it('throws on a non-OK response', async () => {
    const client = new EnrolDeskClient(
      'http://api',
      TENANT,
      fakeFetch(404, { message: 'nope' }),
    );
    await expect(client.getApplication('missing')).rejects.toThrow(
      /failed \(404\)/,
    );
  });
});
