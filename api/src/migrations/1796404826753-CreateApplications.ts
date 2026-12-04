import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateApplications1796404826753 implements MigrationInterface {
  name = 'CreateApplications1796404826753';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."applications_eligibility_program_enum" AS ENUM('snap', 'medicaid', 'ssi', 'fpha', 'veterans_pension', 'income')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."applications_status_enum" AS ENUM('submitted', 'in_review', 'approved', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "applications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "first_name" character varying(100) NOT NULL, "last_name" character varying(100) NOT NULL, "date_of_birth" date NOT NULL, "email" character varying(255), "phone" character varying(20) NOT NULL, "address_line1" character varying(200) NOT NULL, "city" character varying(100) NOT NULL, "state" character(2) NOT NULL, "zip_code" character varying(10) NOT NULL, "eligibility_program" "public"."applications_eligibility_program_enum" NOT NULL, "status" "public"."applications_status_enum" NOT NULL DEFAULT 'submitted', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_938c0a27255637bde919591888f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8ee114cee92e995a9e75c05cfb" ON "applications"  ("status") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8ee114cee92e995a9e75c05cfb"`,
    );
    await queryRunner.query(`DROP TABLE "applications"`);
    await queryRunner.query(`DROP TYPE "public"."applications_status_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."applications_eligibility_program_enum"`,
    );
  }
}
