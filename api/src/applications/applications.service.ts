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
    const application = this.repo.create({ ...dto, email: dto.email ?? null });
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
