import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ComplianceService } from './compliance.service';
import { ComplianceCheckResultDto } from './dto/compliance-check-result.dto';

@ApiTags('compliance')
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
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ComplianceCheckResultDto> {
    return this.compliance.runCheck(id);
  }

  @Get('compliance-findings')
  @ApiOperation({
    summary: 'List stored compliance findings for an application',
  })
  @ApiOkResponse({ type: ComplianceCheckResultDto })
  @ApiNotFoundResponse({ description: 'No application with this id' })
  getFindings(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ComplianceCheckResultDto> {
    return this.compliance.getResult(id);
  }
}
