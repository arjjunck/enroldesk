import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/application.entity';
import { ComplianceAgent } from './compliance.agent';
import { ComplianceController } from './compliance.controller';
import { ComplianceFinding } from './compliance-finding.entity';
import { ComplianceService } from './compliance.service';

@Module({
  imports: [TypeOrmModule.forFeature([Application, ComplianceFinding])],
  providers: [ComplianceService, ComplianceAgent],
  controllers: [ComplianceController],
  exports: [ComplianceService],
})
export class ComplianceModule {}
