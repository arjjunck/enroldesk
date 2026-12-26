import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Application } from './application.entity';
import { decodeCursor, encodeCursor } from './cursor';
import { CreateApplicationDto } from './dto/create-application.dto';
import { PaginatedApplicationsDto } from './dto/paginated-applications.dto';
import { ListApplicationsQuery } from './dto/list-applications.query';
import { TenantContext } from '../tenant/tenant-context';
import { OutboxService } from '../events/outbox.service';
import { APPLICATION_CREATED } from '../events/events.constants';

const DEFAULT_LIMIT = 50;

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(Application)
    private readonly repo: Repository<Application>,
    private readonly tenant: TenantContext,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * The repository bound to the request's RLS transaction, so the database
   * enforces tenant isolation on top of the explicit `provider_id` filters
   * below. Falls back to the injected repository outside a request.
   */
  private get applications(): Repository<Application> {
    return this.tenant.scoped(this.repo);
  }

  async create(
    providerId: string,
    dto: CreateApplicationDto,
  ): Promise<Application> {
    // Copy each field explicitly rather than spreading the DTO instance.
    // This is an allowlist: only known columns can ever be written, so a
    // future extra property on the DTO can't silently slip into the entity
    // (defence in depth on top of the controller's whitelist ValidationPipe).
    const application = this.applications.create({
      providerId,
      firstName: dto.firstName,
      lastName: dto.lastName,
      dateOfBirth: dto.dateOfBirth,
      email: dto.email ?? null,
      phone: dto.phone,
      addressLine1: dto.addressLine1,
      city: dto.city,
      state: dto.state,
      zipCode: dto.zipCode,
      eligibilityProgram: dto.eligibilityProgram,
    });
    const saved = await this.applications.save(application);

    // Emitted in the same tenant transaction as the insert (transactional
    // outbox): the event is committed atomically with the application, and the
    // relay publishes it to trigger an async compliance check. Payload is
    // PII-free — ids and status only.
    await this.outbox.emit({
      providerId,
      eventType: APPLICATION_CREATED,
      aggregateType: 'application',
      aggregateId: saved.id,
      payload: { applicationId: saved.id, status: saved.status },
    });

    return saved;
  }

  /**
   * Keyset (cursor) pagination over (created_at DESC, id DESC).
   *
   * Why keyset and not OFFSET: `OFFSET 100000 LIMIT 50` still makes Postgres
   * read and discard 100 000 rows to reach the page, so deep pages get linearly
   * slower. The row-value seek `(created_at, id) < (cursor)` jumps straight to
   * the client's position using the composite index, so every page costs the
   * same. We fetch `limit + 1` rows to know whether a next page exists without
   * a second COUNT query.
   */
  async findAll(
    providerId: string,
    query: ListApplicationsQuery,
  ): Promise<PaginatedApplicationsDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;

    const qb = this.applications
      .createQueryBuilder('a')
      // Tenant scope first: every row this query can ever see belongs to the
      // caller's provider. 4.2 backs this with row-level security.
      .where('a.provider_id = :providerId', { providerId })
      .orderBy('a.created_at', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .take(limit + 1);

    if (query.status) {
      qb.andWhere('a.status = :status', { status: query.status });
    }

    if (query.cursor) {
      const { createdAt, id } = decodeCursor(query.cursor);
      qb.andWhere(
        '(a.created_at, a.id) < (:cursorCreatedAt::timestamptz, :cursorId::uuid)',
        { cursorCreatedAt: createdAt, cursorId: id },
      );
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
        : null;

    return { items, nextCursor };
  }

  async findOne(providerId: string, id: string): Promise<Application> {
    // Scoped by provider: another tenant's id is indistinguishable from a
    // non-existent one — same 404, no existence leak across tenants.
    const application = await this.applications.findOneBy({ id, providerId });
    if (!application) {
      throw new NotFoundException(`Application ${id} not found`);
    }
    return application;
  }
}
