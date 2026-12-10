import { ApiProperty } from '@nestjs/swagger';
import { ComplianceFinding } from '../compliance-finding.entity';

/** Result of a compliance check: advisory findings only, no decision. */
export class ComplianceCheckResultDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({
    description:
      'Whether the LLM agent ran (false when no ANTHROPIC_API_KEY is configured; deterministic rules still run).',
  })
  llmEnabled!: boolean;

  @ApiProperty({ type: [ComplianceFinding] })
  findings!: ComplianceFinding[];
}
