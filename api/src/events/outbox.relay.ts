import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { IsNull, Repository } from 'typeorm';
import {
  APPLICATION_CREATED,
  COMPLIANCE_QUEUE_NAME,
  type ComplianceJobData,
} from './events.constants';
import { OutboxEvent } from './outbox-event.entity';

const POLL_INTERVAL_MS = 1_000;
const BATCH_SIZE = 50;

/**
 * The relay half of the transactional outbox: polls unpublished rows (across
 * all tenants, on the owner connection, so RLS does not hide other tenants'
 * events) and puts each on the BullMQ queue, then marks it published.
 *
 * Disabled when REDIS_URL is unset — events still accumulate in the outbox and
 * will be published once a relay with Redis runs, so nothing is lost. The job
 * id is the outbox row id, so a crash between enqueue and mark-published just
 * re-enqueues a de-duplicated job (at-least-once delivery).
 */
@Injectable()
export class OutboxRelay implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelay.name);
  private connection?: IORedis;
  private queue?: Queue<ComplianceJobData>;
  private timer?: NodeJS.Timeout;
  private draining = false;

  constructor(
    @InjectRepository(OutboxEvent)
    private readonly repo: Repository<OutboxEvent>,
  ) {}

  onModuleInit(): void {
    const url = process.env.REDIS_URL;
    if (!url) {
      this.logger.warn(
        'REDIS_URL not set — outbox relay disabled (events are recorded but not published).',
      );
      return;
    }
    this.connection = new IORedis(url, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) =>
      this.logger.error(`Redis connection error: ${err.message}`),
    );
    this.queue = new Queue<ComplianceJobData>(COMPLIANCE_QUEUE_NAME, {
      connection: this.connection,
    });
    this.timer = setInterval(() => void this.drain(), POLL_INTERVAL_MS);
    this.logger.log('Outbox relay started');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.queue?.close();
    await this.connection?.quit();
  }

  /** Publish one batch of unpublished events. Exposed for tests. */
  async drain(): Promise<number> {
    if (this.draining || !this.queue) return 0;
    this.draining = true;
    try {
      const rows = await this.repo.find({
        where: { publishedAt: IsNull() },
        order: { createdAt: 'ASC' },
        take: BATCH_SIZE,
      });
      for (const row of rows) {
        if (row.eventType === APPLICATION_CREATED) {
          await this.queue.add(
            APPLICATION_CREATED,
            {
              providerId: row.providerId,
              applicationId: row.aggregateId,
              eventType: row.eventType,
            },
            {
              // jobId = outbox row id makes enqueue idempotent (BullMQ dedupes).
              jobId: row.id,
              removeOnComplete: true,
              // Retry transient worker failures, then leave the job in BullMQ's
              // failed set — our dead-letter queue, kept for inspection/replay.
              attempts: 3,
              backoff: { type: 'exponential', delay: 1_000 },
              removeOnFail: false,
            },
          );
        }
        await this.repo.update(row.id, { publishedAt: new Date() });
      }
      return rows.length;
    } catch (err) {
      this.logger.error(
        'Outbox drain failed',
        err instanceof Error ? err.stack : String(err),
      );
      return 0;
    } finally {
      this.draining = false;
    }
  }
}
