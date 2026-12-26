import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.4 — audit log. An append-only record of sensitive actions (who, which
 * tenant, what action, which resource, outcome). PII-free by design.
 *
 * Tenant-scoped like the other tables, so it gets the same row-level security
 * policy keyed on app.provider_id. The audit writer inserts as the owner
 * connection (outside the per-request tenant transaction), which bypasses RLS;
 * the policy is there to scope any future tenant-facing read of the log.
 */
export class CreateAuditEvents1797300000000 implements MigrationInterface {
  name = 'CreateAuditEvents1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "provider_id" uuid NOT NULL,
        "actor_user_id" varchar(255) NOT NULL,
        "actor_email" varchar(320),
        "action" varchar(100) NOT NULL,
        "resource_type" varchar(50),
        "resource_id" varchar(64),
        "method" varchar(10) NOT NULL,
        "status_code" int NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_events_provider" FOREIGN KEY ("provider_id")
          REFERENCES "providers" ("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_audit_events_provider_created_at"
      ON "audit_events" ("provider_id", "created_at" DESC)
    `);

    // Same tenant isolation as the other tables (see migration 1797200000000).
    await queryRunner.query(
      `GRANT SELECT, INSERT ON audit_events TO enroldesk_app`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_events" FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`
      CREATE POLICY provider_isolation ON "audit_events"
        USING (
          provider_id = nullif(current_setting('app.provider_id', true), '')::uuid
        )
        WITH CHECK (
          provider_id = nullif(current_setting('app.provider_id', true), '')::uuid
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP POLICY IF EXISTS provider_isolation ON "audit_events"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_events"`);
  }
}
