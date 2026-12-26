import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 5.2 — third-party adapters add new finding codes and a new source.
 *
 * Postgres enums are extended with ALTER TYPE ... ADD VALUE. We don't use the
 * new values in this same transaction (only later, at runtime), so this is safe
 * inside the migration's transaction on PG 12+. IF NOT EXISTS keeps it
 * idempotent. Enum values can't be removed in Postgres, so down() is a no-op.
 */
export class AddExternalFindingEnums1797500000000 implements MigrationInterface {
  name = 'AddExternalFindingEnums1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."compliance_findings_source_enum" ADD VALUE IF NOT EXISTS 'external'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."compliance_findings_code_enum" ADD VALUE IF NOT EXISTS 'external_eligibility_denied'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."compliance_findings_code_enum" ADD VALUE IF NOT EXISTS 'external_duplicate'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."compliance_findings_code_enum" ADD VALUE IF NOT EXISTS 'external_check_unavailable'`,
    );
  }

  public async down(): Promise<void> {
    // Postgres does not support removing enum values; nothing to undo.
  }
}
