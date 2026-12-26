import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * An append-only record of a sensitive action: who (actor), on behalf of which
 * tenant (provider), did what (action), to which resource, and how it ended
 * (status). Deliberately PII-free — it stores surrogate ids and the action
 * name, never applicant fields (CLAUDE.md: applicant data is PII and never goes
 * in logs).
 */
@Index('IDX_audit_events_provider_created_at', ['providerId', 'createdAt'])
@Entity('audit_events')
export class AuditEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'provider_id', type: 'uuid' })
  providerId!: string;

  /** The authenticated user's `sub` (or 'dev' in header mode). */
  @Column({ name: 'actor_user_id', type: 'varchar', length: 255 })
  actorUserId!: string;

  @Column({ name: 'actor_email', type: 'varchar', length: 320, nullable: true })
  actorEmail!: string | null;

  /** Dotted action name, e.g. 'application.create', 'compliance.run'. */
  @Column({ type: 'varchar', length: 100 })
  action!: string;

  @Column({
    name: 'resource_type',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  resourceType!: string | null;

  @Column({ name: 'resource_id', type: 'varchar', length: 64, nullable: true })
  resourceId!: string | null;

  @Column({ type: 'varchar', length: 10 })
  method!: string;

  @Column({ name: 'status_code', type: 'int' })
  statusCode!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
