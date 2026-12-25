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
import { Audit } from '../audit/audit.decorator';
import { AuditInterceptor } from '../audit/audit.interceptor';

@ApiTags('applications')
@ApiHeader({
  name: 'X-Provider-Id',
  description: 'Current tenant (provider) id',
  required: true,
})
@UseGuards(TenantGuard)
// Audit (outermost) records @Audit()-marked routes after the tenant transaction
// has settled; the tenant transaction wraps the handler with RLS.
@UseInterceptors(AuditInterceptor, TenantTransactionInterceptor)
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post()
  @Audit('application.create', 'application')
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
  @Audit('application.read', 'application')
  @ApiOkResponse({ description: 'The application', type: Application })
  @ApiNotFoundResponse({ description: 'No application with this id' })
  findOne(
    @ProviderId() providerId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Application> {
    return this.applicationsService.findOne(providerId, id);
  }
}
