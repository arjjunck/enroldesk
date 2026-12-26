import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum EligibilityProgram {
  SNAP = 'snap',
  MEDICAID = 'medicaid',
  SSI = 'ssi',
  FPHA = 'fpha',
  VETERANS_PENSION = 'veterans_pension',
  INCOME = 'income',
}

export enum ApplicationStatus {
  SUBMITTED = 'submitted',
  IN_REVIEW = 'in_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

// Composite index backing the list query (WHERE status ORDER BY created_at
// DESC LIMIT n) and keyset pagination. The authoritative definition — with
// created_at DESC and the id DESC tie-breaker — lives in the migration
// AddApplicationsStatusCreatedAtIndex; this decorator documents the columns.
@Index('IDX_applications_status_created_at', ['status', 'createdAt'])
// Tenant-scoped keyset list index (provider_id, created_at DESC, id DESC); the
// authoritative definition with the DESC ordering lives in the contract
// migration ProviderIdNotNullAndIndexes.
@Index('IDX_applications_provider_created_at', ['providerId', 'createdAt'])
@Entity('applications')
export class Application {
  @ApiProperty({ format: 'uuid' })
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'Owning tenant (provider)' })
  @Column({ name: 'provider_id', type: 'uuid' })
  providerId!: string;

  @ApiProperty({ example: 'Maria' })
  @Column({ name: 'first_name', type: 'varchar', length: 100 })
  firstName!: string;

  @ApiProperty({ example: 'Lopez' })
  @Column({ name: 'last_name', type: 'varchar', length: 100 })
  lastName!: string;

  @ApiProperty({ example: '1985-04-12', description: 'YYYY-MM-DD' })
  @Column({ name: 'date_of_birth', type: 'date' })
  dateOfBirth!: string;

  @ApiProperty({ type: String, nullable: true, example: 'maria@example.com' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  email!: string | null;

  @ApiProperty({ example: '+15125550123' })
  @Column({ type: 'varchar', length: 20 })
  phone!: string;

  @ApiProperty({ example: '100 Main St' })
  @Column({ name: 'address_line1', type: 'varchar', length: 200 })
  addressLine1!: string;

  @ApiProperty({ example: 'Austin' })
  @Column({ type: 'varchar', length: 100 })
  city!: string;

  @ApiProperty({ example: 'TX' })
  @Column({ type: 'char', length: 2 })
  state!: string;

  @ApiProperty({ example: '78701' })
  @Column({ name: 'zip_code', type: 'varchar', length: 10 })
  zipCode!: string;

  @ApiProperty({ enum: EligibilityProgram })
  @Column({
    name: 'eligibility_program',
    type: 'enum',
    enum: EligibilityProgram,
  })
  eligibilityProgram!: EligibilityProgram;

  @ApiProperty({ enum: ApplicationStatus })
  @Column({
    type: 'enum',
    enum: ApplicationStatus,
    default: ApplicationStatus.SUBMITTED,
  })
  status!: ApplicationStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
