import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditEvent } from './audit-event.entity';

export interface AuditRecord {
  providerId: string;
  actorUserId: string;
  actorEmail: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  method: string;
  statusCode: number;
}

/**
 * Writes audit rows. Uses the injected (owner) repository, i.e. outside any
 * tenant RLS transaction, so a request that rolled back is still audited and
 * the audit insert never contends with the request's own transaction.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditEvent)
    private readonly events: Repository<AuditEvent>,
  ) {}

  async record(record: AuditRecord): Promise<void> {
    try {
      await this.events.insert(this.events.create(record));
    } catch (err) {
      // Auditing must never break the request it describes; log and move on.
      this.logger.error(
        `Failed to write audit event ${record.action}`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }
}
