import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateComplianceFindings1796920000000 implements MigrationInterface {
  name = 'CreateComplianceFindings1796920000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."compliance_findings_code_enum" AS ENUM('under_18', 'duplicate_subscriber', 'duplicate_household', 'zip_state_mismatch', 'eligibility_unverified', 'llm_concern')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."compliance_findings_severity_enum" AS ENUM('info', 'warning', 'critical')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."compliance_findings_source_enum" AS ENUM('rule', 'llm')`,
    );
    await queryRunner.query(
      `CREATE TABLE "compliance_findings" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "application_id" uuid NOT NULL, "code" "public"."compliance_findings_code_enum" NOT NULL, "severity" "public"."compliance_findings_severity_enum" NOT NULL, "source" "public"."compliance_findings_source_enum" NOT NULL, "message" text NOT NULL, "data" jsonb, "prompt_version" character varying(100), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_compliance_findings" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_compliance_findings_application_id" ON "compliance_findings" ("application_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "compliance_findings" ADD CONSTRAINT "FK_compliance_findings_application" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "compliance_findings" DROP CONSTRAINT "FK_compliance_findings_application"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_compliance_findings_application_id"`,
    );
    await queryRunner.query(`DROP TABLE "compliance_findings"`);
    await queryRunner.query(
      `DROP TYPE "public"."compliance_findings_source_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."compliance_findings_severity_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."compliance_findings_code_enum"`,
    );
  }
}
