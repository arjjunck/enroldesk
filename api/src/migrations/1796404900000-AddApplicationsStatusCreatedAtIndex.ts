import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Replace the single-column index on `status` with a composite index on
 * (status, created_at DESC, id DESC).
 *
 * The list query is: WHERE status = $1 ORDER BY created_at DESC LIMIT 50.
 * A single-column (status) index still forces a Sort on created_at. The
 * composite index stores rows already ordered by (status, created_at DESC),
 * so Postgres can satisfy the ORDER BY ... LIMIT by walking the index and
 * stopping after 50 rows — no Sort node at all.
 *
 * `id DESC` is the tie-breaker column for keyset (cursor) pagination, so the
 * `(created_at, id) < ($cursor_created_at, $cursor_id)` seek is also fully
 * index-backed and deterministic when two rows share a created_at.
 */
export class AddApplicationsStatusCreatedAtIndex1796404900000 implements MigrationInterface {
  name = 'AddApplicationsStatusCreatedAtIndex1796404900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8ee114cee92e995a9e75c05cfb"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_applications_status_created_at" ON "applications" ("status", "created_at" DESC, "id" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_applications_status_created_at"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8ee114cee92e995a9e75c05cfb" ON "applications" ("status")`,
    );
  }
}
