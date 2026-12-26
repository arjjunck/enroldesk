import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { validateEnv } from './config/env.validation';
import { loggerParams } from './logging/logger.config';
import { HealthModule } from './health/health.module';
import { ApplicationsModule } from './applications/applications.module';
import { ProvidersModule } from './providers/providers.module';
import { LlmModule } from './llm/llm.module';
import { ComplianceModule } from './compliance/compliance.module';
import { AssistantModule } from './assistant/assistant.module';
import { AuditModule } from './audit/audit.module';
import { EventsModule } from './events/events.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // make the configuration available globally
      validate: validateEnv, // fail fast on missing/invalid env at startup
    }),
    LoggerModule.forRoot(loggerParams()),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        url: configService.get<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: false,
      }),
    }),
    LlmModule,
    HealthModule,
    ProvidersModule,
    ApplicationsModule,
    ComplianceModule,
    AssistantModule,
    AuditModule,
    EventsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // One consistent error-response shape across the whole API.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
