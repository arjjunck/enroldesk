import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthPrincipal, PRINCIPAL_KEY } from './auth.types';

/**
 * Injects the authenticated principal (set by TenantGuard). Use on routes that
 * run behind the guard; undefined only if the guard did not run.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthPrincipal | undefined => {
    const req = ctx.switchToHttp().getRequest<Record<string, unknown>>();
    return req[PRINCIPAL_KEY] as AuthPrincipal | undefined;
  },
);
