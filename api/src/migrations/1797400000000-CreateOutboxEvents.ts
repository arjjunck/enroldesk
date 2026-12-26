import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 5.1 — transactional outbox table.
 *
 * Written in the same transaction as the business change (so it is tenant-
 * scoped and gets the same RLS policy). The relay reads/updates it as the owner
 * connection (a system process spanning all tenants), which bypasses RLS; the
 * policy guards the request-path INSERT and any future tenant-facing read.
 */
export class CreateOutboxEvents1797400000000 implements MigrationInterface {
  name = 'CreateOutboxEvents1797400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "outbox_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "provider_id" uuid NOT NULL,
        "event_type" varchar(100) NOT NULL,
        "aggregate_type" varchar(50) NOT NULL,
        "aggregate_id" varchar(64) NOT NULL,
        "payload" jsonb NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "published_at" timestamptz,
        CONSTRAINT "PK_outbox_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_outbox_events_provider" FOREIGN KEY ("provider_id")
          REFERENCES "providers" ("id") ON DELETE RESTRICT
      )
    `);
    // Partial index: the relay only ever scans unpublished rows, oldest first.
    await queryRunner.query(`
      CREATE INDEX "IDX_outbox_unpublished"
      ON "outbox_events" ("created_at")
      WHERE "published_at" IS NULL
    `);

    // Same tenant isolation as the other tables (see migration 1797200000000).
    // The request path only inserts; the relay reads/updates as the owner.
    await queryRunner.query(
      `GRANT SELECT, INSERT ON outbox_events TO enroldesk_app`,
    );
    await queryRunner.query(
      `ALTER TABLE "outbox_events" ENABLE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(
      `ALTER TABLE "outbox_events" FORCE ROW LEVEL SECURITY`,
    );
    await queryRunner.query(`
      CREATE POLICY provider_isolation ON "outbox_events"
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
      `DROP POLICY IF EXISTS provider_isolation ON "outbox_events"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "outbox_events"`);
  }
}
