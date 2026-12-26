import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TenantContext } from './tenant-context';

/** The restricted, non-superuser role that RLS policies are enforced against. */
export const APP_ROLE = 'enroldesk_app';

/**
 * Runs a function inside a tenant transaction: drops to the restricted role and
 * binds `app.provider_id`, so row-level security applies, and makes the
 * transactional EntityManager the active one (via TenantContext) for the
 * duration. Shared by the HTTP path (TenantTransactionInterceptor) and the
 * background worker, so both enforce exactly the same tenant boundary.
 */
@Injectable()
export class TenantTransactionRunner {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tenant: TenantContext,
  ) {}

  run<T>(providerId: string, fn: () => Promise<T> | T): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SET LOCAL ROLE ${APP_ROLE}`);
      await manager.query(`SELECT set_config('app.provider_id', $1, true)`, [
        providerId,
      ]);
      return this.tenant.run(manager, () => Promise.resolve(fn()));
    });
  }
}
