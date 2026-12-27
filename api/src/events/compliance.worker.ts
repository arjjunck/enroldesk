import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { ComplianceService } from '../compliance/compliance.service';
import { TenantTransactionRunner } from '../tenant/tenant-transaction.runner';
import {
  COMPLIANCE_QUEUE_NAME,
  type ComplianceJobData,
} from './events.constants';

/**
 * Consumes compliance jobs and runs the check in the background, off the
 * request path. Crucially it re-enters the *same* tenant boundary as an HTTP
 * request — TenantTransactionRunner sets the role and binds app.provider_id —
 * so row-level security applies to the worker exactly as it does to the API.
 *
 * Disabled when REDIS_URL is unset (the synchronous POST /compliance-check
 * endpoint still works; async processing is simply off).
 */
@Injectable()
export class ComplianceEventsWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ComplianceEventsWorker.name);
  private connection?: IORedis;
  private worker?: Worker<ComplianceJobData>;

  constructor(
    private readonly runner: TenantTransactionRunner,
    private readonly compliance: ComplianceService,
  ) {}

  onModuleInit(): void {
    const url = process.env.REDIS_URL;
    if (!url) return;
    this.connection = new IORedis(url, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) =>
      this.logger.error(`Redis connection error: ${err.message}`),
    );
    this.worker = new Worker<ComplianceJobData>(
      COMPLIANCE_QUEUE_NAME,
      (job: Job<ComplianceJobData>) => this.process(job),
      { connection: this.connection },
    );
    this.worker.on('failed', (job, err) =>
      this.logger.error(
        `Compliance job ${job?.id ?? '?'} failed: ${err.message}`,
      ),
    );
    this.logger.log('Compliance worker started');
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.connection?.quit();
  }

  private async process(job: Job<ComplianceJobData>): Promise<void> {
    const { providerId, applicationId } = job.data;
    // Re-enter the tenant boundary so RLS applies to the background work too.
    await this.runner.run(providerId, () =>
      this.compliance.runCheck(providerId, applicationId),
    );
  }
}
