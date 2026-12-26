import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ComplianceModule } from '../compliance/compliance.module';
import { TenantModule } from '../tenant/tenant.module';
import { ComplianceEventsWorker } from './compliance.worker';
import { OutboxEvent } from './outbox-event.entity';
import { OutboxRelay } from './outbox.relay';
import { OutboxService } from './outbox.service';

/**
 * Event-driven plumbing (5.1): the transactional outbox (OutboxService, always
 * on) plus the Redis/BullMQ relay and worker (started only when REDIS_URL is
 * set). OutboxService is exported for producers (e.g. ApplicationsService) to
 * emit events inside their own transaction.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([OutboxEvent]),
    TenantModule,
    ComplianceModule,
  ],
  providers: [OutboxService, OutboxRelay, ComplianceEventsWorker],
  exports: [OutboxService],
})
export class EventsModule {}
