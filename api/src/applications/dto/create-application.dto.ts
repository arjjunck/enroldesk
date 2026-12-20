import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { EligibilityProgram } from '../application.entity';
//data transfer object for creating a new application
export class CreateApplicationDto {

  @ApiProperty({ example: 'Maria' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Lopez' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName!: string;

  @ApiProperty({ example: '1985-04-12', description: 'YYYY-MM-DD' })
  @IsDateString({ strict: true })
  dateOfBirth!: string;

  @ApiPropertyOptional({ example: 'maria@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiProperty({
    example: '+15125550123',
    description: 'US number, E.164 format',
  })
  @Matches(/^\+1\d{10}$/, {
    message: 'phone must be a US number like +15125550123',
  })
  phone!: string;

  @ApiProperty({ example: '100 Main St' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1!: string;

  @ApiProperty({ example: 'Austin' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city!: string;

  @ApiProperty({ example: 'TX', description: 'Two-letter US state code' })
  @Matches(/^[A-Z]{2}$/, { message: 'state must be a two-letter code like TX' })
  state!: string;

  @ApiProperty({ example: '78701' })
  @Matches(/^\d{5}(-\d{4})?$/, {
    message: 'zipCode must be 12345 or 12345-6789',
  })
  zipCode!: string;

  @ApiProperty({ enum: EligibilityProgram, example: EligibilityProgram.SNAP })
  @IsEnum(EligibilityProgram)
  eligibilityProgram!: EligibilityProgram;
}
