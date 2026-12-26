import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 4.1 multi-tenancy — EXPAND step.
 *
 * Creates the `providers` table, seeds a default provider, and adds a NULLABLE
 * `provider_id` to every tenant-owned table, backfilling existing rows onto the
 * default provider. Nullable + backfill is deliberate: old rows and any code
 * still running mid-deploy keep working. A later CONTRACT migration makes the
 * column NOT NULL and adds indexes, once all rows are backfilled and all code
 * writes provider_id.
 */
export class CreateProvidersAndAddProviderId1797000000000 implements MigrationInterface {
  name = 'CreateProvidersAndAddProviderId1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. The tenant table.
    await queryRunner.query(`
      CREATE TABLE "providers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(200) NOT NULL,
        "slug" varchar(100) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_providers" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_providers_slug" UNIQUE ("slug")
      )
    `);

    // 2. Seed the default provider (fixed id: migration, seed and tests agree).
    await queryRunner.query(`
      INSERT INTO "providers" ("id", "name", "slug")
      VALUES ('00000000-0000-4000-8000-000000000001', 'Default Provider', 'default')
    `);

    // 3. applications.provider_id — nullable for now, FK, then backfill.
    await queryRunner.query(`
      ALTER TABLE "applications" ADD COLUMN "provider_id" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE "applications"
      ADD CONSTRAINT "FK_applications_provider"
      FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE "applications"
      SET "provider_id" = '00000000-0000-4000-8000-000000000001'
      WHERE "provider_id" IS NULL
    `);

    // 4. compliance_findings.provider_id — denormalised onto the table (rather
    //    than joined through applications) so 4.2's RLS policy can key on this
    //    column directly. Same nullable → FK → backfill pattern.
    await queryRunner.query(`
      ALTER TABLE "compliance_findings" ADD COLUMN "provider_id" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE "compliance_findings"
      ADD CONSTRAINT "FK_compliance_findings_provider"
      FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE "compliance_findings"
      SET "provider_id" = '00000000-0000-4000-8000-000000000001'
      WHERE "provider_id" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "compliance_findings" DROP CONSTRAINT "FK_compliance_findings_provider"
    `);
    await queryRunner.query(`
      ALTER TABLE "compliance_findings" DROP COLUMN "provider_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "applications" DROP CONSTRAINT "FK_applications_provider"
    `);
    await queryRunner.query(`
      ALTER TABLE "applications" DROP COLUMN "provider_id"
    `);
    await queryRunner.query(`DROP TABLE "providers"`);
  }
}
