import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './test-app';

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
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE TABLE "applications" CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('POST /applications creates an application and GET lists it', async () => {
    const created = await http()
      .post('/applications')
      .send(validPayload)
      .expect(201);

    expect(created.body.id).toBeDefined();
    expect(created.body.status).toBe('submitted');
    expect(created.body.email).toBeNull();

    const list = await http().get('/applications').expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(created.body.id);
    expect(list.body.nextCursor).toBeNull();
  });

  it('GET /applications/:id returns the application', async () => {
    const created = await http().post('/applications').send(validPayload);

    const found = await http()
      .get(`/applications/${created.body.id}`)
      .expect(200);

    expect(found.body.firstName).toBe('Maria');
  });

  it('GET /applications/:id returns 404 (consistent error shape) for an unknown id', async () => {
    const res = await http()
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
    const res = await http().get('/applications/not-a-uuid').expect(400);
    expect(res.body.statusCode).toBe(400);
  });

  it('POST /applications returns 400 with per-field messages for an invalid body', async () => {
    const res = await http()
      .post('/applications')
      .send({ firstName: '', phone: 'nope', state: 'texas' })
      .expect(400);

    expect(res.body.statusCode).toBe(400);
    expect(Array.isArray(res.body.message)).toBe(true);
    expect(res.body.message.join(' ')).toContain('phone');
  });

  it('POST /applications rejects unknown properties (mass-assignment guard)', async () => {
    const res = await http()
      .post('/applications')
      .send({ ...validPayload, status: 'approved' })
      .expect(400);

    expect(res.body.message.join(' ')).toContain('status');
  });

  it('GET /applications?status= filters by status', async () => {
    await http().post('/applications').send(validPayload);
    await http().post('/applications').send(validPayload);

    const submitted = await http()
      .get('/applications?status=submitted')
      .expect(200);
    expect(submitted.body.items).toHaveLength(2);

    const approved = await http()
      .get('/applications?status=approved')
      .expect(200);
    expect(approved.body.items).toHaveLength(0);
  });

  it('paginates with a keyset cursor', async () => {
    for (let i = 0; i < 3; i++) {
      await http().post('/applications').send(validPayload).expect(201);
    }

    const page1 = await http().get('/applications?limit=2').expect(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.nextCursor).not.toBeNull();

    const page2 = await http()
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
});
