import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Transactional outbox row. The whole point of the pattern: a domain event is
 * written in the *same database transaction* as the change that produced it, so
 * the event can never be lost (committed but not published) or phantom
 * (published but the change rolled back). A separate relay later reads
 * unpublished rows and puts them on the queue.
 *
 * Payload is PII-free — ids and enums only — because events flow to a queue and
 * possibly other systems (CLAUDE.md: applicant data never leaves in logs/events).
 */
@Index('IDX_outbox_unpublished', ['publishedAt', 'createdAt'])
@Entity('outbox_events')
export class OutboxEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'provider_id', type: 'uuid' })
  providerId!: string;

  /** e.g. 'application.created'. */
  @Column({ name: 'event_type', type: 'varchar', length: 100 })
  eventType!: string;

  @Column({ name: 'aggregate_type', type: 'varchar', length: 50 })
  aggregateType!: string;

  @Column({ name: 'aggregate_id', type: 'varchar', length: 64 })
  aggregateId!: string;

  @Column({ type: 'jsonb' })
  payload!: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** Null until the relay has enqueued it. */
  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;
}
