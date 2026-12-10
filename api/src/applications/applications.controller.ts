import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Application } from './application.entity';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { ListApplicationsQuery } from './dto/list-applications.query';
import { PaginatedApplicationsDto } from './dto/paginated-applications.dto';

@ApiTags('applications')
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post()
  @ApiCreatedResponse({ description: 'Application created', type: Application })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  create(@Body() dto: CreateApplicationDto): Promise<Application> {
    return this.applicationsService.create(dto);
  }

  @Get()
  @ApiOkResponse({
    description: 'A page of applications, newest first (keyset pagination)',
    type: PaginatedApplicationsDto,
  })
  findAll(
    @Query() query: ListApplicationsQuery,
  ): Promise<PaginatedApplicationsDto> {
    return this.applicationsService.findAll(query);
  }

  @Get(':id')
  @ApiOkResponse({ description: 'The application', type: Application })
  @ApiNotFoundResponse({ description: 'No application with this id' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Application> {
    return this.applicationsService.findOne(id);
  }
}
