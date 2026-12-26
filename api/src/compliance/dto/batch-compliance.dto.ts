import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

/** Request body for submitting a bulk compliance review. */
export class SubmitBatchComplianceDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Application ids to review in one batch (1–1000).',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  applicationIds!: string[];
}

/** Result of submitting a batch. */
export class BatchSubmitResultDto {
  @ApiProperty({ description: 'Provider batch job id — poll status with it.' })
  jobId!: string;

  @ApiProperty({ description: 'Number of applications submitted.' })
  submitted!: number;
}

/** Per-status counts for a batch job. */
export class BatchCountsDto {
  @ApiProperty() processing!: number;
  @ApiProperty() succeeded!: number;
  @ApiProperty() errored!: number;
  @ApiProperty() canceled!: number;
  @ApiProperty() expired!: number;
}

/** Current processing status of a batch job. */
export class BatchStatusDto {
  @ApiProperty() id!: string;

  @ApiProperty({ enum: ['in_progress', 'canceling', 'ended'] })
  status!: 'in_progress' | 'canceling' | 'ended';

  @ApiProperty({ type: BatchCountsDto })
  counts!: BatchCountsDto;
}

/** Result of collecting (and persisting) a finished batch. */
export class BatchCollectResultDto {
  @ApiProperty() jobId!: string;

  @ApiProperty({ enum: ['in_progress', 'canceling', 'ended'] })
  status!: 'in_progress' | 'canceling' | 'ended';

  @ApiProperty({
    description: 'Applications whose findings were stored.',
  })
  persisted!: number;

  @ApiProperty({
    description:
      'Applications whose LLM output was unusable (errored/expired/invalid); rule findings were still stored.',
  })
  llmDropped!: number;
}
