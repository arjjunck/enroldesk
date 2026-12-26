import {
  CallHandler,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  NestInterceptor,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { from, lastValueFrom, Observable } from 'rxjs';
import { DataSource } from 'typeorm';
import { PROVIDER_ID_KEY } from './tenant.guard';
import { TenantContext } from './tenant-context';

/** The restricted, non-superuser role that RLS policies are enforced against. */
const APP_ROLE = 'enroldesk_app';

/**
 * Runs each tenant request inside one transaction that enforces row-level
 * security:
 *
 *   SET LOCAL ROLE enroldesk_app;                     -- RLS now applies
 *   SELECT set_config('app.provider_id', $providerId, true);  -- bind tenant
 *
 * then executes the route handler inside TenantContext so every query runs on
 * this connection. `SET LOCAL` ties both settings to the transaction, so a
 * pooled connection can never carry one tenant's binding into the next request.
 *
 * Must run after TenantGuard (guards run before interceptors), which is what
 * sets `req[PROVIDER_ID_KEY]`.
 */
@Injectable()
export class TenantTransactionInterceptor implements NestInterceptor {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tenant: TenantContext,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Record<string, unknown>>();
    const providerId = req[PROVIDER_ID_KEY];

    if (typeof providerId !== 'string') {
      // The guard must have run first; a missing provider here is a wiring bug,
      // not a client error.
      throw new InternalServerErrorException(
        'TenantTransactionInterceptor ran without a resolved provider',
      );
    }

    return from(
      this.dataSource.transaction(async (manager) => {
        await manager.query(`SET LOCAL ROLE ${APP_ROLE}`);
        await manager.query(`SELECT set_config('app.provider_id', $1, true)`, [
          providerId,
        ]);
        return this.tenant.run(manager, () => lastValueFrom(next.handle()));
      }),
    );
  }
}
