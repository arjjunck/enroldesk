import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';
import { OutboxRelay } from '../src/events/outbox.relay';

const validApp = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  dateOfBirth: '1990-01-01',
  email: 'ada@example.com',
  phone: '+15550000000',
  addressLine1: '1 Main St',
  city: 'Austin',
  state: 'TX',
  zipCode: '78701',
  eligibilityProgram: 'snap',
};

/**
 * The transactional outbox write — proven without Redis. Creating an
 * application must leave an unpublished `application.created` row, committed
 * atomically with the application.
 */
describe('Outbox (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await createTestApp();
    ds = app.get<DataSource>(getDataSourceToken());
  });

  afterAll(async () => {
    await ds.query('TRUNCATE TABLE applications CASCADE');
    await ds.query('TRUNCATE TABLE outbox_events');
    await app.close();
  });

  const post = (url: string) =>
    request(app.getHttpServer())
      .post(url)
      .set('X-Provider-Id', DEFAULT_PROVIDER_ID);

  it('writes a PII-free application.created event on create', async () => {
    const res = await post('/applications').send(validApp).expect(201);
    const id = (res.body as { id: string }).id;

    const rows: {
      event_type: string;
      aggregate_id: string;
      payload: Record<string, unknown>;
      published_at: Date | null;
    }[] = await ds.query(
      `SELECT event_type, aggregate_id, payload, published_at
       FROM outbox_events WHERE aggregate_id = $1`,
      [id],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].event_type).toBe('application.created');
    expect(rows[0].published_at).toBeNull(); // relay disabled (no REDIS_URL)
    expect(rows[0].payload).toEqual({ applicationId: id, status: 'submitted' });
    // No applicant PII in the event payload.
    expect(JSON.stringify(rows[0].payload)).not.toContain('Ada');
    expect(JSON.stringify(rows[0].payload)).not.toContain('ada@example.com');
  });
});

/**
 * The relay + worker loop against a real Redis. Gated on REDIS_TEST_URL so the
 * default suite (and local runs without Redis) stay green; CI sets it.
 */
const describeRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeRedis('Outbox relay + worker (e2e, Redis)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const prior = process.env.REDIS_URL;

  beforeAll(async () => {
    process.env.REDIS_URL = process.env.REDIS_TEST_URL;
    app = await createTestApp();
    ds = app.get<DataSource>(getDataSourceToken());
  });

  afterAll(async () => {
    await ds.query('TRUNCATE TABLE applications CASCADE');
    await ds.query('TRUNCATE TABLE outbox_events');
    await app.close();
    if (prior === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = prior;
  });

  const post = (url: string) =>
    request(app.getHttpServer())
      .post(url)
      .set('X-Provider-Id', DEFAULT_PROVIDER_ID);

  it('publishes the event and the worker runs the compliance check', async () => {
    // A zip/state mismatch (CA zip, TX state) trips a deterministic rule, so the
    // worker's check writes at least one finding — no LLM key needed.
    const res = await post('/applications')
      .send({ ...validApp, state: 'TX', zipCode: '90001' })
      .expect(201);
    const id = (res.body as { id: string }).id;

    // Drive the relay deterministically (it also polls on a timer).
    const published = await app.get(OutboxRelay).drain();
    expect(published).toBeGreaterThanOrEqual(1);

    // The worker processes asynchronously; poll for the findings it writes.
    const deadline = Date.now() + 15_000;
    let count = 0;
    while (Date.now() < deadline) {
      const [row]: [{ n: number }] = await ds.query(
        `SELECT count(*)::int AS n FROM compliance_findings WHERE application_id = $1`,
        [id],
      );
      count = row.n;
      if (count > 0) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    // The applicant triggers at least one deterministic rule, so findings exist.
    expect(count).toBeGreaterThan(0);

    const [outbox]: [{ published_at: Date | null }] = await ds.query(
      `SELECT published_at FROM outbox_events WHERE aggregate_id = $1`,
      [id],
    );
    expect(outbox.published_at).not.toBeNull();
  }, 30_000);
});
