import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/application.entity';
import { ComplianceFinding } from '../compliance/compliance-finding.entity';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({
  imports: [TypeOrmModule.forFeature([Application, ComplianceFinding])],
  providers: [AssistantService],
  controllers: [AssistantController],
})
export class AssistantModule {}
