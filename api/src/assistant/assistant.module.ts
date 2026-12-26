import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/application.entity';
import { ComplianceFinding } from '../compliance/compliance-finding.entity';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { TenantModule } from '../tenant/tenant.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Application, ComplianceFinding]),
    TenantModule,
  ],
  providers: [AssistantService],
  controllers: [AssistantController],
})
export class AssistantModule {}
