import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { TenantGuard } from './tenant.guard';

/**
 * Provides TenantGuard (which needs the Provider repository). Feature modules
 * whose controllers are tenant-scoped import this and apply `@UseGuards(TenantGuard)`.
 */
@Module({
  imports: [ProvidersModule],
  providers: [TenantGuard],
  // Re-export ProvidersModule: @UseGuards(TenantGuard) instantiates the guard in
  // the consuming module's injector, so that module needs the guard's own
  // dependency (the Provider repository) visible too.
  exports: [TenantGuard, ProvidersModule],
})
export class TenantModule {}
