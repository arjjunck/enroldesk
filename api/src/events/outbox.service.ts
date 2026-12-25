import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantContext } from '../tenant/tenant-context';
import { OutboxEvent } from './outbox-event.entity';

export interface EmitInput {
  providerId: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

/**
 * Writes outbox rows. `emit` runs on the active tenant manager, so when called
 * from inside a tenant transaction (the normal case) the event commits
 * atomically with the business change — that atomicity is the whole point of
 * the outbox. The relay publishes the rows later.
 */
@Injectable()
export class OutboxService {
  constructor(
    @InjectRepository(OutboxEvent)
    private readonly repo: Repository<OutboxEvent>,
    private readonly tenant: TenantContext,
  ) {}

  emit(input: EmitInput): Promise<OutboxEvent> {
    const repo = this.tenant.scoped(this.repo);
    return repo.save(
      repo.create({
        providerId: input.providerId,
        eventType: input.eventType,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        payload: input.payload,
        publishedAt: null,
      }),
    );
  }
}
