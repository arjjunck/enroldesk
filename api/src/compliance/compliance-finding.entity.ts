import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Stable codes for compliance findings. Deterministic rules own the first five;
 * LLM_CONCERN is the only code the AI agent can produce (its output is mapped to
 * this code by our code, never by the model — see ComplianceAgent).
 */
export enum FindingCode {
  UNDER_18 = 'under_18',
  DUPLICATE_SUBSCRIBER = 'duplicate_subscriber',
  DUPLICATE_HOUSEHOLD = 'duplicate_household',
  ZIP_STATE_MISMATCH = 'zip_state_mismatch',
  ELIGIBILITY_UNVERIFIED = 'eligibility_unverified',
  LLM_CONCERN = 'llm_concern',
}

export enum FindingSeverity {
  INFO = 'info',
  WARNING = 'warning',
  CRITICAL = 'critical',
}

export enum FindingSource {
  RULE = 'rule',
  LLM = 'llm',
}

/**
 * A single compliance signal on an application. Findings are ADVISORY: they flag
 * concerns for a human reviewer and never change an application's status. (Hard
 * rule: no agent may approve or reject — AI flags, humans decide.)
 *
 * Messages and `data` must be PII-free: no name, email, phone or street. Quasi-
 * identifiers already needed for the signal (age, state, ZIP prefix, program,
 * internal application ids) are allowed.
 */
@Index('IDX_compliance_findings_application_id', ['applicationId'])
@Entity('compliance_findings')
export class ComplianceFinding {
  @ApiProperty({ format: 'uuid' })
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'Owning tenant (provider)' })
  @Column({ name: 'provider_id', type: 'uuid' })
  providerId!: string;

  @ApiProperty({ format: 'uuid' })
  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @ApiProperty({ enum: FindingCode })
  @Column({ type: 'enum', enum: FindingCode })
  code!: FindingCode;

  @ApiProperty({ enum: FindingSeverity })
  @Column({ type: 'enum', enum: FindingSeverity })
  severity!: FindingSeverity;

  @ApiProperty({ enum: FindingSource })
  @Column({ type: 'enum', enum: FindingSource })
  source!: FindingSource;

  @ApiProperty({ description: 'Human-readable, PII-free explanation' })
  @Column({ type: 'text' })
  message!: string;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: 'PII-safe structured context (counts, ids, codes)',
  })
  @Column({ type: 'jsonb', nullable: true })
  data!: Record<string, unknown> | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Prompt version for LLM-sourced findings',
  })
  @Column({
    name: 'prompt_version',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  promptVersion!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
