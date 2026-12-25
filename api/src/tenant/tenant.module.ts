import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { TenantContext } from './tenant-context';
import { TenantGuard } from './tenant.guard';
import { TenantTransactionInterceptor } from './tenant-transaction.interceptor';

/**
 * Tenant plumbing:
 *  - TenantGuard resolves the provider from the request (needs the Provider repo).
 *  - TenantContext carries the request's tenant-scoped EntityManager.
 *  - TenantTransactionInterceptor opens the per-request RLS transaction.
 *
 * Feature modules whose controllers are tenant-scoped import this and apply
 * `@UseGuards(TenantGuard)` + `@UseInterceptors(TenantTransactionInterceptor)`.
 */
@Module({
  imports: [ProvidersModule],
  providers: [TenantGuard, TenantContext, TenantTransactionInterceptor],
  // Re-export ProvidersModule: @UseGuards(TenantGuard) instantiates the guard in
  // the consuming module's injector, so that module needs the guard's own
  // dependency (the Provider repository) visible too.
  exports: [
    TenantGuard,
    TenantContext,
    TenantTransactionInterceptor,
    ProvidersModule,
  ],
})
export class TenantModule {}
