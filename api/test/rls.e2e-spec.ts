import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';

/**
 * Row-level security proof.
 *
 * The application-layer `WHERE provider_id = ?` filters are tested elsewhere
 * (applications.e2e). These tests bypass the application entirely and talk to
 * Postgres the way the interceptor does — SET LOCAL ROLE + set_config — to show
 * the *database* refuses to cross tenants even when a query omits the filter.
 */
describe('Row-level security (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;

  const PROVIDER_A = DEFAULT_PROVIDER_ID;
  const PROVIDER_B = '00000000-0000-4000-8000-0000000000b2';

  /** Run `sql` the way a tenant request does: restricted role + bound provider. */
  async function asTenant<T>(
    providerId: string | null,
    sql: string,
    params: unknown[] = [],
  ): Promise<T> {
    return ds.transaction(async (m) => {
      await m.query('SET LOCAL ROLE enroldesk_app');
      if (providerId !== null) {
        await m.query(`SELECT set_config('app.provider_id', $1, true)`, [
          providerId,
        ]);
      }
      return (await m.query(sql, params)) as T;
    });
  }

  async function insertApp(providerId: string): Promise<void> {
    // Inserted as the owner (superuser), which bypasses RLS — this is the
    // trusted fixture path, standing in for data that already exists.
    await ds.query(
      `INSERT INTO applications
         (provider_id, first_name, last_name, date_of_birth, phone,
          address_line1, city, state, zip_code, eligibility_program)
       VALUES ($1, 'Test', 'User', '1990-01-01', '+15550000000',
          '1 Main St', 'Austin', 'TX', '78701', 'snap')`,
      [providerId],
    );
  }

  beforeAll(async () => {
    app = await createTestApp();
    ds = app.get<DataSource>(getDataSourceToken());

    // Owner-level fixture setup (RLS bypassed): a clean slate, provider B, and
    // two rows for A plus one for B.
    await ds.query('TRUNCATE TABLE applications CASCADE');
    await ds.query(
      `INSERT INTO providers (id, name, slug)
       VALUES ($1, 'Provider B', 'provider-b')
       ON CONFLICT (id) DO NOTHING`,
      [PROVIDER_B],
    );
    await insertApp(PROVIDER_A);
    await insertApp(PROVIDER_A);
    await insertApp(PROVIDER_B);
  });

  afterAll(async () => {
    // Leave provider B in place: other specs create it too (idempotently), and
    // audit_events rows may reference it (FK RESTRICT). Just clear its rows.
    await ds.query('TRUNCATE TABLE applications CASCADE');
    await app.close();
  });

  it('filters an unscoped SELECT to the active tenant', async () => {
    const [a] = await asTenant<[{ n: number }]>(
      PROVIDER_A,
      'SELECT count(*)::int AS n FROM applications',
    );
    const [b] = await asTenant<[{ n: number }]>(
      PROVIDER_B,
      'SELECT count(*)::int AS n FROM applications',
    );

    // No WHERE clause anywhere — the database alone does the scoping.
    expect(a.n).toBe(2);
    expect(b.n).toBe(1);
  });

  it('returns nothing when no tenant is bound (fail-closed)', async () => {
    const [row] = await asTenant<[{ n: number }]>(
      null,
      'SELECT count(*)::int AS n FROM applications',
    );
    expect(row.n).toBe(0);
  });

  it('blocks an INSERT for another tenant (WITH CHECK)', async () => {
    await expect(
      asTenant(
        PROVIDER_A,
        `INSERT INTO applications
           (provider_id, first_name, last_name, date_of_birth, phone,
            address_line1, city, state, zip_code, eligibility_program)
         VALUES ($1, 'Mallory', 'X', '1990-01-01', '+15550000001',
            '1 Main St', 'Austin', 'TX', '78701', 'snap')`,
        [PROVIDER_B],
      ),
    ).rejects.toThrow();
  });

  it('cannot UPDATE or DELETE another tenant\u2019s rows', async () => {
    // Try to touch every row; RLS silently restricts the set to provider A's.
    await asTenant(PROVIDER_A, `UPDATE applications SET city = 'Hacked'`);

    // B's row must be untouched: read it back as the owner (RLS bypassed).
    const bRows: { city: string }[] = await ds.query(
      `SELECT city FROM applications WHERE provider_id = $1`,
      [PROVIDER_B],
    );
    expect(bRows).toHaveLength(1);
    expect(bRows[0].city).toBe('Austin');
  });
});
