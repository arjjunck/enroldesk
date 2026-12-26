import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from './application.entity';
import { ApplicationsService } from './applications.service';
import { decodeCursor } from './cursor';
import { CreateApplicationDto } from './dto/create-application.dto';
import { TenantContext } from '../tenant/tenant-context';
import { OutboxService } from '../events/outbox.service';

/**
 * In-memory stand-in for the parts of TypeORM's QueryBuilder that
 * ApplicationsService.findAll uses. It interprets the query by the parameters
 * the service passes (status / cursor), not by parsing SQL, then sorts by
 * (created_at DESC, id DESC) and applies the take() limit — mirroring what
 * Postgres does with the composite index.
 */
class FakeQueryBuilder {
  private providerFilter?: string;
  private statusFilter?: ApplicationStatus;
  private cursor?: { createdAt: string; id: string };
  private limit = Infinity;

  constructor(private readonly rows: Application[]) {}

  orderBy(): this {
    return this;
  }
  addOrderBy(): this {
    return this;
  }
  take(n: number): this {
    this.limit = n;
    return this;
  }
  where(_sql: string, params: Record<string, unknown>): this {
    return this.applyParams(params);
  }
  andWhere(_sql: string, params: Record<string, unknown>): this {
    return this.applyParams(params);
  }
  private applyParams(params: Record<string, unknown>): this {
    if (params.providerId !== undefined) {
      this.providerFilter = params.providerId as string;
    }
    if (params.status !== undefined) {
      this.statusFilter = params.status as ApplicationStatus;
    }
    if (params.cursorCreatedAt !== undefined) {
      this.cursor = {
        createdAt: params.cursorCreatedAt as string,
        id: params.cursorId as string,
      };
    }
    return this;
  }
  getMany(): Promise<Application[]> {
    let result = [...this.rows];
    if (this.providerFilter) {
      result = result.filter((r) => r.providerId === this.providerFilter);
    }
    if (this.statusFilter) {
      result = result.filter((r) => r.status === this.statusFilter);
    }
    if (this.cursor) {
      const c = this.cursor;
      result = result.filter((r) => {
        const t = r.createdAt.toISOString();
        return t < c.createdAt || (t === c.createdAt && r.id < c.id);
      });
    }
    result.sort((a, b) => {
      const ta = a.createdAt.toISOString();
      const tb = b.createdAt.toISOString();
      if (ta !== tb) return ta < tb ? 1 : -1; // created_at DESC
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0; // id DESC
    });
    return Promise.resolve(result.slice(0, this.limit));
  }
}

class FakeApplicationRepository {
  rows: Application[] = [];

  create(data: Partial<Application>): Application {
    return Object.assign(new Application(), data);
  }

  save(app: Application): Promise<Application> {
    // Emulate what the real Postgres column defaults do: fill in id/status/
    // timestamps only when the caller left them unset. `new Application()`
    // defines every class field as an own `undefined` property, so we must
    // use `?? default` rather than letting `app` overwrite the defaults.
    const saved = Object.assign(new Application(), app, {
      id: app.id ?? randomUUID(),
      status: app.status ?? ApplicationStatus.SUBMITTED,
      createdAt: app.createdAt ?? new Date(),
      updatedAt: new Date(),
    });
    this.rows.push(saved);
    return Promise.resolve(saved);
  }

  createQueryBuilder(_alias: string): FakeQueryBuilder {
    return new FakeQueryBuilder(this.rows);
  }

  findOneBy(where: {
    id: string;
    providerId?: string;
  }): Promise<Application | null> {
    return Promise.resolve(
      this.rows.find(
        (r) =>
          r.id === where.id &&
          (where.providerId === undefined || r.providerId === where.providerId),
      ) ?? null,
    );
  }
}

const PROVIDER_A = '00000000-0000-0000-0000-00000000000a';
const PROVIDER_B = '00000000-0000-0000-0000-00000000000b';

const dto: CreateApplicationDto = {
  firstName: 'Maria',
  lastName: 'Lopez',
  dateOfBirth: '1985-04-12',
  phone: '+15125550123',
  addressLine1: '100 Main St',
  city: 'Austin',
  state: 'TX',
  zipCode: '78701',
  eligibilityProgram: EligibilityProgram.SNAP,
};

/** Build a persisted-looking row with an explicit createdAt (minutes apart). */
function row(
  minutesAgo: number,
  status: ApplicationStatus = ApplicationStatus.SUBMITTED,
  providerId: string = PROVIDER_A,
): Application {
  return Object.assign(new Application(), {
    id: randomUUID(),
    providerId,
    status,
    createdAt: new Date(Date.now() - minutesAgo * 60_000),
  });
}

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let repo: FakeApplicationRepository;

  beforeEach(async () => {
    repo = new FakeApplicationRepository();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        { provide: getRepositoryToken(Application), useValue: repo },
        // No request is active in a unit test, so TenantContext.scoped() returns
        // the fake repo above unchanged — the RLS transaction is exercised in e2e.
        TenantContext,
        // Outbox write is exercised in e2e; here it is a no-op spy.
        {
          provide: OutboxService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();
    service = moduleRef.get(ApplicationsService);
  });

  it('creates an application with status "submitted"', async () => {
    const created = await service.create(PROVIDER_A, dto);

    expect(created.id).toBeDefined();
    expect(created.status).toBe(ApplicationStatus.SUBMITTED);
    expect(created.providerId).toBe(PROVIDER_A);
    expect(repo.rows).toHaveLength(1);
  });

  it('stores a missing email as null', async () => {
    const created = await service.create(PROVIDER_A, dto);

    expect(created.email).toBeNull();
  });

  it('keeps a provided email', async () => {
    const created = await service.create(
      PROVIDER_A,
      Object.assign({}, dto, { email: 'maria@example.com' }),
    );

    expect(created.email).toBe('maria@example.com');
  });

  it('finds an application by id', async () => {
    const created = await service.create(PROVIDER_A, dto);

    const found = await service.findOne(PROVIDER_A, created.id);

    expect(found.firstName).toBe('Maria');
  });

  it('throws NotFoundException for an unknown id', async () => {
    await expect(service.findOne(PROVIDER_A, randomUUID())).rejects.toThrow(
      NotFoundException,
    );
  });

  it('findOne is tenant-scoped: another provider cannot read the row (404)', async () => {
    const created = await service.create(PROVIDER_A, dto);

    // Provider B asks for Provider A's application by its real id.
    await expect(service.findOne(PROVIDER_B, created.id)).rejects.toThrow(
      NotFoundException,
    );
    // Its true owner still sees it.
    await expect(
      service.findOne(PROVIDER_A, created.id),
    ).resolves.toMatchObject({ id: created.id });
  });

  it('findAll is tenant-scoped: returns only the caller provider rows', async () => {
    repo.rows.push(row(1, ApplicationStatus.SUBMITTED, PROVIDER_A));
    repo.rows.push(row(2, ApplicationStatus.SUBMITTED, PROVIDER_A));
    repo.rows.push(row(3, ApplicationStatus.SUBMITTED, PROVIDER_B));

    const forA = await service.findAll(PROVIDER_A, {});
    expect(forA.items).toHaveLength(2);
    expect(forA.items.every((a) => a.providerId === PROVIDER_A)).toBe(true);

    const forB = await service.findAll(PROVIDER_B, {});
    expect(forB.items).toHaveLength(1);
    expect(forB.items[0].providerId).toBe(PROVIDER_B);
  });

  it('findAll returns only applications matching the status filter', async () => {
    repo.rows.push(row(1, ApplicationStatus.SUBMITTED));
    repo.rows.push(row(2, ApplicationStatus.IN_REVIEW));

    const { items } = await service.findAll(PROVIDER_A, {
      status: ApplicationStatus.IN_REVIEW,
    });

    expect(items).toHaveLength(1);
    expect(items[0].status).toBe(ApplicationStatus.IN_REVIEW);
  });

  it('findAll returns every application when no status filter is given', async () => {
    repo.rows.push(row(1), row(2), row(3));

    const { items } = await service.findAll(PROVIDER_A, {});

    expect(items).toHaveLength(3);
  });

  it('findAll orders newest first', async () => {
    const newest = row(1);
    const oldest = row(10);
    repo.rows.push(oldest, newest);

    const { items } = await service.findAll(PROVIDER_A, {});

    expect(items[0].id).toBe(newest.id);
    expect(items[1].id).toBe(oldest.id);
  });

  it('findAll returns a nextCursor only when more rows remain', async () => {
    repo.rows.push(row(1), row(2), row(3));

    const firstPage = await service.findAll(PROVIDER_A, { limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();

    const lastPage = await service.findAll(PROVIDER_A, {
      limit: 2,
      cursor: firstPage.nextCursor!,
    });
    expect(lastPage.items).toHaveLength(1);
    expect(lastPage.nextCursor).toBeNull();
  });

  it('findAll paginates without gaps or overlaps across pages', async () => {
    const created = [row(1), row(2), row(3), row(4), row(5)];
    repo.rows.push(...created);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await service.findAll(PROVIDER_A, {
        limit: 2,
        cursor: cursor ?? undefined,
      });
      seen.push(...page.items.map((a) => a.id));
      cursor = page.nextCursor;
    } while (cursor);

    // created[0] is the newest (1 min ago); newest-first == created order.
    expect(seen).toEqual(created.map((a) => a.id));
    expect(new Set(seen).size).toBe(created.length);
  });

  it('findAll encodes the last row of the page into nextCursor', async () => {
    const rows = [row(1), row(2), row(3)];
    repo.rows.push(...rows);

    const { items, nextCursor } = await service.findAll(PROVIDER_A, {
      limit: 2,
    });
    const decoded = decodeCursor(nextCursor!);

    expect(decoded.id).toBe(items[1].id);
    expect(decoded.createdAt).toBe(items[1].createdAt.toISOString());
  });
});
