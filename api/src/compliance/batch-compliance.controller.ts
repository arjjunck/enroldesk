import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Audit } from '../audit/audit.decorator';
import { AuditInterceptor } from '../audit/audit.interceptor';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ProviderId } from '../tenant/provider-id.decorator';
import { TenantGuard } from '../tenant/tenant.guard';
import { TenantTransactionInterceptor } from '../tenant/tenant-transaction.interceptor';
import { BatchComplianceService } from './batch-compliance.service';
import {
  BatchCollectResultDto,
  BatchStatusDto,
  BatchSubmitResultDto,
  SubmitBatchComplianceDto,
} from './dto/batch-compliance.dto';

/**
 * Bulk compliance review via the Message Batches API — an admin, non-interactive
 * flow (submit → poll → collect), distinct from the synchronous per-application
 * check. Findings are advisory only; this never decides an application.
 */
@ApiTags('compliance')
@ApiHeader({
  name: 'X-Provider-Id',
  description: 'Current tenant (provider) id',
  required: true,
})
@UseGuards(TenantGuard, RolesGuard)
@UseInterceptors(AuditInterceptor, TenantTransactionInterceptor)
@Controller('compliance/batch')
export class BatchComplianceController {
  constructor(private readonly batch: BatchComplianceService) {}

  @Post()
  @HttpCode(202)
  @Roles('admin')
  @Audit('compliance.batch.submit', 'application')
  @ApiOperation({
    summary: 'Submit a bulk compliance review',
    description:
      'Submits many applications as one Message Batch (~50% cheaper, async over ' +
      'minutes). Returns a job id to poll. Findings are stored on collect.',
  })
  @ApiOkResponse({ type: BatchSubmitResultDto })
  submit(
    @ProviderId() providerId: string,
    @Body() dto: SubmitBatchComplianceDto,
  ): Promise<BatchSubmitResultDto> {
    return this.batch.submit(providerId, dto.applicationIds);
  }

  @Get(':jobId')
  @Roles('staff', 'admin')
  @Audit('compliance.batch.status', 'application')
  @ApiOperation({ summary: 'Get the status of a batch review job' })
  @ApiOkResponse({ type: BatchStatusDto })
  status(@Param('jobId') jobId: string): Promise<BatchStatusDto> {
    return this.batch.status(jobId);
  }

  @Post(':jobId/collect')
  @HttpCode(200)
  @Roles('admin')
  @Audit('compliance.batch.collect', 'application')
  @ApiOperation({
    summary: 'Collect a finished batch and store its findings',
    description:
      'A no-op while the job is still processing. Idempotent per application.',
  })
  @ApiOkResponse({ type: BatchCollectResultDto })
  collect(
    @ProviderId() providerId: string,
    @Param('jobId') jobId: string,
  ): Promise<BatchCollectResultDto> {
    return this.batch.collect(providerId, jobId);
  }
}
