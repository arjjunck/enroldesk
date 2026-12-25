import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ComplianceService } from './compliance.service';
import { ComplianceCheckResultDto } from './dto/compliance-check-result.dto';
import { ProviderId } from '../tenant/provider-id.decorator';
import { TenantGuard } from '../tenant/tenant.guard';
import { TenantTransactionInterceptor } from '../tenant/tenant-transaction.interceptor';

@ApiTags('compliance')
@ApiHeader({
  name: 'X-Provider-Id',
  description: 'Current tenant (provider) id',
  required: true,
})
@UseGuards(TenantGuard)
// Reads + the persist transaction run inside the per-request RLS transaction.
@UseInterceptors(TenantTransactionInterceptor)
@Controller('applications/:id')
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  @Post('compliance-check')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Run the compliance check',
    description:
      'Runs deterministic rules plus the LLM agent and stores the findings. ' +
      'Findings are advisory — this never approves or rejects the application.',
  })
  @ApiOkResponse({ type: ComplianceCheckResultDto })
  @ApiNotFoundResponse({ description: 'No application with this id' })
  runCheck(
    @ProviderId() providerId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ComplianceCheckResultDto> {
    return this.compliance.runCheck(providerId, id);
  }

  @Get('compliance-findings')
  @ApiOperation({
    summary: 'List stored compliance findings for an application',
  })
  @ApiOkResponse({ type: ComplianceCheckResultDto })
  @ApiNotFoundResponse({ description: 'No application with this id' })
  getFindings(
    @ProviderId() providerId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ComplianceCheckResultDto> {
    return this.compliance.getResult(providerId, id);
  }
}
