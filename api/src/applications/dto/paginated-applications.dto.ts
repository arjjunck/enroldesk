import { ApiProperty } from '@nestjs/swagger';
import { Application } from '../application.entity';

export class PaginatedApplicationsDto {
  @ApiProperty({ type: () => [Application] })
  items!: Application[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Pass as ?cursor= to fetch the next page. Null when there are no more rows.',
  })
  nextCursor!: string | null;
}
