import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/application.entity';
import { LLM_CLIENT, type LlmClient } from '../llm/llm-client.interface';
import { BatchComplianceController } from './batch-compliance.controller';
import { BatchComplianceService } from './batch-compliance.service';
import { ComplianceAgent } from './compliance.agent';
import { ComplianceJudge } from './compliance.judge';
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
  providers: [
    ComplianceService,
    {
      provide: ComplianceAgent,
      inject: [LLM_CLIENT, ConfigService],
      useFactory: (llm: LlmClient, config: ConfigService): ComplianceAgent =>
        new ComplianceAgent(
          llm,
          config.get<boolean>('COMPLIANCE_CASCADE') ?? true,
          config.get<boolean>('COMPLIANCE_MULTI_AGENT') ?? false,
        ),
    },
    {
      provide: ComplianceJudge,
      inject: [LLM_CLIENT, ConfigService],
      useFactory: (llm: LlmClient, config: ConfigService): ComplianceJudge =>
        new ComplianceJudge(
          llm,
          config.get<boolean>('COMPLIANCE_JUDGE') ?? false,
        ),
    },
    BatchComplianceService,
  ],
  controllers: [ComplianceController, BatchComplianceController],
  exports: [ComplianceService],
})
export class ComplianceModule {}
