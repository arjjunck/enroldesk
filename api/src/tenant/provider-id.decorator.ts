import {
  createParamDecorator,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import { PROVIDER_ID_KEY } from './tenant.guard';

/**
 * Injects the current tenant's provider id, resolved by `TenantGuard`.
 *
 * If it is missing the guard was not applied to the route — a programming error,
 * not a client one — so we fail loudly with a 500 rather than silently running a
 * query with `undefined` and leaking across tenants.
 */
export const ProviderId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const req = context.switchToHttp().getRequest<Record<string, unknown>>();
    const providerId = req[PROVIDER_ID_KEY];
    if (typeof providerId !== 'string') {
      throw new InternalServerErrorException(
        'providerId missing on request — TenantGuard is not applied to this route',
      );
    }
    return providerId;
  },
);
