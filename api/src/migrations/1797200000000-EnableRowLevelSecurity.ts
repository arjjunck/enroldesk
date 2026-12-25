import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.2 — PostgreSQL Row-Level Security.
 *
 * App-layer `WHERE provider_id = ?` is the first line of defence; this migration
 * adds the database-level backstop. Even a query that forgets the filter — or a
 * SQL-injection that strips it — cannot cross tenants, because Postgres itself
 * refuses the rows.
 *
 * How enforcement works at runtime (see TenantTransactionInterceptor):
 *   - The app authenticates to Postgres as the owner role, which is a superuser
 *     and so BYPASSES RLS. RLS is only checked for a non-superuser,
 *     non-BYPASSRLS role.
 *   - So each tenant request runs inside a transaction that first does
 *       SET LOCAL ROLE enroldesk_app;         -- drop to a restricted role
 *       SELECT set_config('app.provider_id', $1, true);  -- bind the tenant
 *     `enroldesk_app` is NOSUPERUSER NOBYPASSRLS, so within that transaction the
 *     policies below apply. `SET LOCAL` scopes both to the transaction, so a
 *     pooled connection never leaks one tenant's role/GUC into another request.
 *
 * The role is NOLOGIN: the app never connects as it directly, it only SET ROLEs
 * into it from the owner connection, so there is no password to manage or commit.
 */
export class EnableRowLevelSecurity1797200000000 implements MigrationInterface {
  name = 'EnableRowLevelSecurity1797200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Restricted application role. Idempotent so re-running on a fresh clone is
    // safe. CURRENT_USER (the migration/owner role) is made a member so it can
    // SET ROLE into it at runtime.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'enroldesk_app') THEN
          CREATE ROLE enroldesk_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`GRANT enroldesk_app TO CURRENT_USER`);

    // The restricted role needs table privileges: RLS narrows which rows it may
    // touch, but GRANT decides whether it may touch the table at all.
    await queryRunner.query(`GRANT USAGE ON SCHEMA public TO enroldesk_app`);
    await queryRunner.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON applications TO enroldesk_app`,
    );
    await queryRunner.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON compliance_findings TO enroldesk_app`,
    );
    // Read-only on providers (the tenant guard resolves providers on the owner
    // connection, but grant it so a future tenant-scoped read still works).
    await queryRunner.query(`GRANT SELECT ON providers TO enroldesk_app`);

    for (const table of ['applications', 'compliance_findings']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`,
      );
      // FORCE so the policy applies even to the table owner, not just to other
      // roles — defence in depth if the owner is ever made non-superuser.
      await queryRunner.query(
        `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`,
      );
      // One policy for all commands. `nullif(..., '')` turns an unset or blank
      // GUC into NULL (not a cast error), and `provider_id = NULL` is NULL, which
      // matches no row and fails every WITH CHECK — so the default is deny
      // (fail-closed) even when a connection forgets to bind a tenant.
      await queryRunner.query(`
        CREATE POLICY provider_isolation ON "${table}"
          USING (
            provider_id = nullif(current_setting('app.provider_id', true), '')::uuid
          )
          WITH CHECK (
            provider_id = nullif(current_setting('app.provider_id', true), '')::uuid
          )
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['applications', 'compliance_findings']) {
      await queryRunner.query(
        `DROP POLICY IF EXISTS provider_isolation ON "${table}"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" NO FORCE ROW LEVEL SECURITY`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" DISABLE ROW LEVEL SECURITY`,
      );
    }

    await queryRunner.query(`REVOKE SELECT ON providers FROM enroldesk_app`);
    await queryRunner.query(
      `REVOKE SELECT, INSERT, UPDATE, DELETE ON compliance_findings FROM enroldesk_app`,
    );
    await queryRunner.query(
      `REVOKE SELECT, INSERT, UPDATE, DELETE ON applications FROM enroldesk_app`,
    );
    await queryRunner.query(`REVOKE USAGE ON SCHEMA public FROM enroldesk_app`);

    // The role itself is a cluster-level object shared by every database on the
    // server (dev and test both reference it). Dropping it here would fail while
    // any other database still grants it privileges, so we leave the empty
    // NOLOGIN role in place — it is inert without the grants above. Remove it by
    // hand (`DROP ROLE enroldesk_app`) once no database depends on it.
  }
}
