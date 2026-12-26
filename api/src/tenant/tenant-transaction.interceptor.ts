import {
  CallHandler,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  NestInterceptor,
} from '@nestjs/common';
import { from, lastValueFrom, Observable } from 'rxjs';
import { PROVIDER_ID_KEY } from './tenant.guard';
import { TenantTransactionRunner } from './tenant-transaction.runner';

/**
 * Runs each tenant request inside the shared tenant transaction (see
 * TenantTransactionRunner): SET LOCAL ROLE + bound app.provider_id, with the
 * transactional manager active, so every query the handler issues is subject to
 * row-level security.
 *
 * Must run after TenantGuard (guards run before interceptors), which sets
 * `req[PROVIDER_ID_KEY]`.
 */
@Injectable()
export class TenantTransactionInterceptor implements NestInterceptor {
  constructor(private readonly runner: TenantTransactionRunner) {}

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
      this.runner.run(providerId, () => lastValueFrom(next.handle())),
    );
  }
}
