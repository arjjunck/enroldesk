import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A tenant. Every piece of applicant data belongs to exactly one provider, and
 * the app may never read across providers (enforced in queries now, and by
 * Postgres row-level security in milestone 4.2).
 */
@Entity('providers')
export class Provider {
  @ApiProperty({ format: 'uuid' })
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ApiProperty({ example: 'Lone Star Health' })
  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @ApiProperty({ example: 'lone-star-health' })
  @Column({ type: 'varchar', length: 100, unique: true })
  slug!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
