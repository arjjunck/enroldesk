import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Application } from './application.entity';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { ListApplicationsQuery } from './dto/list-applications.query';
import { PaginatedApplicationsDto } from './dto/paginated-applications.dto';
import { ProviderId } from '../tenant/provider-id.decorator';
import { TenantGuard } from '../tenant/tenant.guard';
import { TenantTransactionInterceptor } from '../tenant/tenant-transaction.interceptor';

@ApiTags('applications')
@ApiHeader({
  name: 'X-Provider-Id',
  description: 'Current tenant (provider) id',
  required: true,
})
@UseGuards(TenantGuard)
// Every read and write runs inside the per-request RLS transaction.
@UseInterceptors(TenantTransactionInterceptor)
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post()
  @ApiCreatedResponse({ description: 'Application created', type: Application })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  create(
    @ProviderId() providerId: string,
    @Body() dto: CreateApplicationDto,
  ): Promise<Application> {
    return this.applicationsService.create(providerId, dto);
  }

  @Get()
  @ApiOkResponse({
    description: 'A page of applications, newest first (keyset pagination)',
    type: PaginatedApplicationsDto,
  })
  findAll(
    @ProviderId() providerId: string,
    @Query() query: ListApplicationsQuery,
  ): Promise<PaginatedApplicationsDto> {
    return this.applicationsService.findAll(providerId, query);
  }

  @Get(':id')
  @ApiOkResponse({ description: 'The application', type: Application })
  @ApiNotFoundResponse({ description: 'No application with this id' })
  findOne(
    @ProviderId() providerId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Application> {
    return this.applicationsService.findOne(providerId, id);
  }
}
