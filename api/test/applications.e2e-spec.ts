import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';

const PROVIDER_A = DEFAULT_PROVIDER_ID;
const PROVIDER_B = '00000000-0000-4000-8000-0000000000b2';
const UNKNOWN_PROVIDER = '00000000-0000-4000-8000-0000000000ff';

const validPayload = {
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

describe('Applications (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    // A second tenant for isolation tests (the default provider is seeded by
    // the migration). Idempotent so re-runs are safe.
    await dataSource.query(
      `INSERT INTO "providers" ("id", "name", "slug")
       VALUES ($1, 'Provider B', 'provider-b')
       ON CONFLICT ("id") DO NOTHING`,
      [PROVIDER_B],
    );
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE "applications" CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  // Request helpers that carry a tenant header, the way the web app will.
  const as = (providerId: string) => ({
    post: (url: string) => http().post(url).set('X-Provider-Id', providerId),
    get: (url: string) => http().get(url).set('X-Provider-Id', providerId),
  });
  const api = as(PROVIDER_A);

  it('POST /applications creates an application and GET lists it', async () => {
    const created = await api
      .post('/applications')
      .send(validPayload)
      .expect(201);

    expect(created.body.id).toBeDefined();
    expect(created.body.status).toBe('submitted');
    expect(created.body.email).toBeNull();

    const list = await api.get('/applications').expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(created.body.id);
    expect(list.body.nextCursor).toBeNull();
  });

  it('GET /applications/:id returns the application', async () => {
    const created = await api.post('/applications').send(validPayload);

    const found = await api.get(`/applications/${created.body.id}`).expect(200);

    expect(found.body.firstName).toBe('Maria');
  });

  it('GET /applications/:id returns 404 (consistent error shape) for an unknown id', async () => {
    const res = await api
      .get('/applications/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d')
      .expect(404);

    expect(res.body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      path: '/applications/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
    });
    expect(res.body.requestId).toBeDefined();
    expect(res.body.timestamp).toBeDefined();
  });

  it('GET /applications/:id returns 400 for a non-uuid id', async () => {
    const res = await api.get('/applications/not-a-uuid').expect(400);
    expect(res.body.statusCode).toBe(400);
  });

  it('POST /applications returns 400 with per-field messages for an invalid body', async () => {
    const res = await api
      .post('/applications')
      .send({ firstName: '', phone: 'nope', state: 'texas' })
      .expect(400);

    expect(res.body.statusCode).toBe(400);
    expect(Array.isArray(res.body.message)).toBe(true);
    expect(res.body.message.join(' ')).toContain('phone');
  });

  it('POST /applications rejects unknown properties (mass-assignment guard)', async () => {
    const res = await api
      .post('/applications')
      .send({ ...validPayload, status: 'approved' })
      .expect(400);

    expect(res.body.message.join(' ')).toContain('status');
  });

  it('GET /applications?status= filters by status', async () => {
    await api.post('/applications').send(validPayload);
    await api.post('/applications').send(validPayload);

    const submitted = await api
      .get('/applications?status=submitted')
      .expect(200);
    expect(submitted.body.items).toHaveLength(2);

    const approved = await api.get('/applications?status=approved').expect(200);
    expect(approved.body.items).toHaveLength(0);
  });

  it('paginates with a keyset cursor', async () => {
    for (let i = 0; i < 3; i++) {
      await api.post('/applications').send(validPayload).expect(201);
    }

    const page1 = await api.get('/applications?limit=2').expect(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.nextCursor).not.toBeNull();

    const page2 = await api
      .get(
        `/applications?limit=2&cursor=${encodeURIComponent(page1.body.nextCursor)}`,
      )
      .expect(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.nextCursor).toBeNull();

    // No overlap between pages.
    const ids = new Set([
      ...page1.body.items.map((a: { id: string }) => a.id),
      ...page2.body.items.map((a: { id: string }) => a.id),
    ]);
    expect(ids.size).toBe(3);
  });

  describe('tenant isolation', () => {
    it('Provider B cannot read or list Provider A data', async () => {
      const created = await api.post('/applications').send(validPayload);
      const bob = as(PROVIDER_B);

      // B gets 404 for A's application by its real id (no existence leak).
      await bob.get(`/applications/${created.body.id}`).expect(404);

      // B's own list is empty; A still sees the row.
      expect(
        (await bob.get('/applications').expect(200)).body.items,
      ).toHaveLength(0);
      expect(
        (await api.get('/applications').expect(200)).body.items,
      ).toHaveLength(1);
    });

    it('rejects a request with no X-Provider-Id header (400)', async () => {
      await http().get('/applications').expect(400);
    });

    it('rejects a malformed X-Provider-Id header (400)', async () => {
      await http()
        .get('/applications')
        .set('X-Provider-Id', 'not-a-uuid')
        .expect(400);
    });

    it('rejects an unknown provider (403)', async () => {
      await as(UNKNOWN_PROVIDER).get('/applications').expect(403);
    });
  });
});
