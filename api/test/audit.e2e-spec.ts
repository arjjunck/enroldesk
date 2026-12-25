import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';

/**
 * The audit log records sensitive actions. Runs in header mode (default), where
 * the dev principal is actor 'dev' with staff+admin roles.
 */
describe('Audit log (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;

  const validApp = {
    firstName: 'Grace',
    lastName: 'Hopper',
    dateOfBirth: '1980-05-05',
    phone: '+15550000000',
    addressLine1: '1 Navy Yard',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    eligibilityProgram: 'snap',
  };

  beforeAll(async () => {
    app = await createTestApp();
    ds = app.get<DataSource>(getDataSourceToken());
  });

  afterAll(async () => {
    await ds.query('TRUNCATE TABLE applications CASCADE');
    await ds.query('TRUNCATE TABLE audit_events');
    await app.close();
  });

  const post = (url: string) =>
    request(app.getHttpServer())
      .post(url)
      .set('X-Provider-Id', DEFAULT_PROVIDER_ID);
  const get = (url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set('X-Provider-Id', DEFAULT_PROVIDER_ID);

  async function auditRows(
    action: string,
    resourceId?: string,
  ): Promise<Record<string, unknown>[]> {
    return ds.query(
      `SELECT action, actor_user_id, resource_type, resource_id, method, status_code
       FROM audit_events
       WHERE action = $1 ${resourceId ? 'AND resource_id = $2' : ''}
       ORDER BY created_at DESC`,
      resourceId ? [action, resourceId] : [action],
    );
  }

  it('records application.create with the created id and actor', async () => {
    const res = await post('/applications').send(validApp).expect(201);
    const id = (res.body as { id: string }).id;

    const rows = await auditRows('application.create', id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'application.create',
      actor_user_id: 'dev',
      resource_type: 'application',
      resource_id: id,
      method: 'POST',
      status_code: 201,
    });
  });

  it('records application.read on a GET by id', async () => {
    const created = await post('/applications').send(validApp).expect(201);
    const id = (created.body as { id: string }).id;

    await get(`/applications/${id}`).expect(200);

    const rows = await auditRows('application.read', id);
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].method).toBe('GET');
  });

  it('records compliance.run as a staff action', async () => {
    const created = await post('/applications').send(validApp).expect(201);
    const id = (created.body as { id: string }).id;

    await post(`/applications/${id}/compliance-check`).expect(200);

    const rows = await auditRows('compliance.run', id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'compliance.run',
      resource_id: id,
      method: 'POST',
    });
  });

  it('does not audit unmarked routes (list is not in the log)', async () => {
    await get('/applications').expect(200);
    const rows = await auditRows('application.list');
    expect(rows).toHaveLength(0);
  });
});
