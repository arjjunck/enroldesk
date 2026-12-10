import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Application } from './application.entity';
import { CreateApplicationDto } from './dto/create-application.dto';
import { ListApplicationsQuery } from './dto/list-applications.query';

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(Application)
    private readonly repo: Repository<Application>,
  ) {}

  create(dto: CreateApplicationDto): Promise<Application> {
    // Copy each field explicitly rather than spreading the DTO instance.
    // This is an allowlist: only known columns can ever be written, so a
    // future extra property on the DTO can't silently slip into the entity
    // (defence in depth on top of the controller's whitelist ValidationPipe).
    const application = this.repo.create({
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
    return this.repo.save(application);
  }

  findAll(query: ListApplicationsQuery): Promise<Application[]> {
    return this.repo.find({
      where: query.status ? { status: query.status } : {},
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async findOne(id: string): Promise<Application> {
    const application = await this.repo.findOneBy({ id });
    if (!application) {
      throw new NotFoundException(`Application ${id} not found`);
    }
    return application;
  }
}
