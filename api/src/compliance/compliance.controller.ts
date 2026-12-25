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
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Audit } from '../audit/audit.decorator';
import { AuditInterceptor } from '../audit/audit.interceptor';

@ApiTags('compliance')
@ApiHeader({
  name: 'X-Provider-Id',
  description: 'Current tenant (provider) id',
  required: true,
})
// TenantGuard resolves the principal, then RolesGuard enforces any @Roles().
@UseGuards(TenantGuard, RolesGuard)
// Audit (outermost) records the action; the tenant transaction wraps the
// handler (reads + the persist transaction) with RLS.
@UseInterceptors(AuditInterceptor, TenantTransactionInterceptor)
@Controller('applications/:id')
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  @Post('compliance-check')
  @HttpCode(200)
  // Triggering a check is a staff action; reading findings (below) is open to
  // any authenticated tenant user. In header mode the dev principal has these
  // roles, so local dev and existing e2e are unaffected.
  @Roles('staff', 'admin')
  @Audit('compliance.run', 'application')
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
  @Audit('compliance.read', 'application')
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
