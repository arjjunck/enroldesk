import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/application.entity';
import { ComplianceAgent } from './compliance.agent';
import { ComplianceController } from './compliance.controller';
import { ComplianceFinding } from './compliance-finding.entity';
import { ComplianceService } from './compliance.service';
import { TenantModule } from '../tenant/tenant.module';
import { AuditModule } from '../audit/audit.module';
import { ExternalModule } from '../external/external.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Application, ComplianceFinding]),
    TenantModule,
    AuditModule,
    ExternalModule,
  ],
  providers: [ComplianceService, ComplianceAgent],
  controllers: [ComplianceController],
  exports: [ComplianceService],
})
export class ComplianceModule {}
