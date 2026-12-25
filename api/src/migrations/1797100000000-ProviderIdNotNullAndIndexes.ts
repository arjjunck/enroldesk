import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.1 multi-tenancy — CONTRACT step.
 *
 * Now that every row is backfilled (expand migration) and all code writes
 * provider_id, tighten the column to NOT NULL and add tenant-scoped indexes.
 * Running this before the code was deployed would have broken inserts; running
 * it after is safe.
 */
export class ProviderIdNotNullAndIndexes1797100000000 implements MigrationInterface {
  name = 'ProviderIdNotNullAndIndexes1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "applications" ALTER COLUMN "provider_id" SET NOT NULL
    `);
    // Backs the tenant-scoped keyset list: WHERE provider_id = ?
    // ORDER BY created_at DESC, id DESC.
    await queryRunner.query(`
      CREATE INDEX "IDX_applications_provider_created_at"
      ON "applications" ("provider_id", "created_at" DESC, "id" DESC)
    `);

    await queryRunner.query(`
      ALTER TABLE "compliance_findings" ALTER COLUMN "provider_id" SET NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_compliance_findings_provider_application"
      ON "compliance_findings" ("provider_id", "application_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_compliance_findings_provider_application"`,
    );
    await queryRunner.query(`
      ALTER TABLE "compliance_findings" ALTER COLUMN "provider_id" DROP NOT NULL
    `);
    await queryRunner.query(
      `DROP INDEX "IDX_applications_provider_created_at"`,
    );
    await queryRunner.query(`
      ALTER TABLE "applications" ALTER COLUMN "provider_id" DROP NOT NULL
    `);
  }
}
