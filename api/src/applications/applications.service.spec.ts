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
import { CreateApplicationDto } from './dto/create-application.dto';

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

  find(options: { where: Partial<Application> }): Promise<Application[]> {
    const { status } = options.where;
    return Promise.resolve(
      this.rows.filter((r) => !status || r.status === status),
    );
  }

  findOneBy(where: { id: string }): Promise<Application | null> {
    return Promise.resolve(this.rows.find((r) => r.id === where.id) ?? null);
  }
}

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

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let repo: FakeApplicationRepository;

  beforeEach(async () => {
    repo = new FakeApplicationRepository();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        { provide: getRepositoryToken(Application), useValue: repo },
      ],
    }).compile();
    service = moduleRef.get(ApplicationsService);
  });

  it('creates an application with status "submitted"', async () => {
    const created = await service.create(dto);

    expect(created.id).toBeDefined();
    expect(created.status).toBe(ApplicationStatus.SUBMITTED);
    expect(repo.rows).toHaveLength(1);
  });

  it('stores a missing email as null', async () => {
    const created = await service.create(dto);

    expect(created.email).toBeNull();
  });

  it('keeps a provided email', async () => {
    const created = await service.create({
      ...dto,
      email: 'maria@example.com',
    });

    expect(created.email).toBe('maria@example.com');
  });

  it('finds an application by id', async () => {
    const created = await service.create(dto);

    const found = await service.findOne(created.id);

    expect(found.firstName).toBe('Maria');
  });

  it('throws NotFoundException for an unknown id', async () => {
    await expect(service.findOne(randomUUID())).rejects.toThrow(
      NotFoundException,
    );
  });

  it('findAll returns only applications matching the status filter', async () => {
    await service.create(dto); // defaults to "submitted"
    repo.rows.push(
      Object.assign(new Application(), {
        id: randomUUID(),
        status: ApplicationStatus.IN_REVIEW,
      }),
    );

    const inReview = await service.findAll({
      status: ApplicationStatus.IN_REVIEW,
    });

    expect(inReview).toHaveLength(1);
    expect(inReview[0].status).toBe(ApplicationStatus.IN_REVIEW);
  });

  it('findAll returns every application when no status filter is given', async () => {
    await service.create(dto);
    await service.create(dto);

    const all = await service.findAll({});

    expect(all).toHaveLength(2);
  });
});
