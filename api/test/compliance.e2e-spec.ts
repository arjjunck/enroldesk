import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';

const basePayload = {
  firstName: 'Maria',
  lastName: 'Lopez',
  dateOfBirth: '1985-04-12',
  phone: '+15125550123',
  addressLine1: '100 Main St',
  city: 'Austin',
  state: 'TX',
  zipCode: '78701',
  eligibilityProgram: 'snap',
};

describe('Compliance (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    // CASCADE because compliance_findings has a FK to applications.
    await dataSource.query('TRUNCATE TABLE "applications" CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  // Every tenant-scoped route needs the provider header; default-provider rows
  // are what this suite works with.
  const api = {
    post: (url: string) =>
      http().post(url).set('X-Provider-Id', DEFAULT_PROVIDER_ID),
    get: (url: string) =>
      http().get(url).set('X-Provider-Id', DEFAULT_PROVIDER_ID),
  };

  async function createApplication(
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const res = await api
      .post('/applications')
      .send({ ...basePayload, ...overrides })
      .expect(201);
    return res.body.id as string;
  }

  function codesOf(body: { findings: { code: string }[] }): string[] {
    return body.findings.map((f) => f.code);
  }

  it('flags under-18, income-unverified and ZIP/state mismatch without deciding', async () => {
    // minor + income eligibility + a TX ZIP on a CA application
    const id = await createApplication({
      dateOfBirth: '2015-06-01',
      eligibilityProgram: 'income',
      state: 'CA',
      zipCode: '78701',
    });

    const res = await api
      .post(`/applications/${id}/compliance-check`)
      .expect(200);

    expect(res.body.llmEnabled).toBe(false); // no ANTHROPIC_API_KEY in tests
    const codes = codesOf(res.body);
    expect(codes).toEqual(
      expect.arrayContaining([
        'under_18',
        'eligibility_unverified',
        'zip_state_mismatch',
      ]),
    );
    // Hard rule: the check never approves or rejects.
    const appAfter = await api
      .get(`/applications/${id}`)
      .set('X-Provider-Id', DEFAULT_PROVIDER_ID)
      .expect(200);
    expect(appAfter.body.status).toBe('submitted');
  });

  it('produces no findings for a clean adult SNAP application', async () => {
    const id = await createApplication();
    const res = await api
      .post(`/applications/${id}/compliance-check`)
      .expect(200);
    expect(res.body.findings).toHaveLength(0);
  });

  it('flags external eligibility denial from the third-party adapter', async () => {
    // The mock eligibility verifier can't confirm MEDICAID enrollment, so the
    // external adapter's verdict flows through to a finding.
    const id = await createApplication({ eligibilityProgram: 'medicaid' });
    const res = await api
      .post(`/applications/${id}/compliance-check`)
      .expect(200);

    const external = res.body.findings.find(
      (f: { code: string }) => f.code === 'external_eligibility_denied',
    );
    expect(external).toBeDefined();
    expect(external.source).toBe('external');
    expect(external.severity).toBe('critical');
  });

  it('flags a duplicate subscriber across applications', async () => {
    await createApplication({ email: 'dup@example.com' });
    const second = await createApplication({
      email: 'dup@example.com',
      addressLine1: '200 Other Ave',
    });

    const res = await api
      .post(`/applications/${second}/compliance-check`)
      .expect(200);

    const subscriber = res.body.findings.find(
      (f: { code: string }) => f.code === 'duplicate_subscriber',
    );
    expect(subscriber).toBeDefined();
    expect(subscriber.severity).toBe('critical');
    expect(subscriber.data.count).toBeGreaterThanOrEqual(1);
  });

  it('stores findings and is idempotent on re-run', async () => {
    const id = await createApplication({ dateOfBirth: '2015-06-01' });

    const first = await api
      .post(`/applications/${id}/compliance-check`)
      .expect(200);
    const second = await api
      .post(`/applications/${id}/compliance-check`)
      .expect(200);

    // Re-running replaces, not accumulates.
    expect(second.body.findings).toHaveLength(first.body.findings.length);

    const listed = await api
      .get(`/applications/${id}/compliance-findings`)
      .expect(200);
    expect(codesOf(listed.body)).toContain('under_18');
  });

  it('returns 404 for an unknown application on both endpoints', async () => {
    const missing = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    await api.post(`/applications/${missing}/compliance-check`).expect(404);
    await api.get(`/applications/${missing}/compliance-findings`).expect(404);
  });

  it('rejects a non-uuid id with 400', async () => {
    await api.post('/applications/not-a-uuid/compliance-check').expect(400);
  });
});
