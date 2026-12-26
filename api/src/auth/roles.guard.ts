import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthPrincipal, PRINCIPAL_KEY } from './auth.types';
import { ROLES_KEY } from './roles.decorator';

/**
 * Enforces `@Roles()`. Runs after TenantGuard, which puts the principal on the
 * request. No `@Roles()` metadata means the route is open to any authenticated
 * tenant user.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Record<string, unknown>>();
    const principal = req[PRINCIPAL_KEY] as AuthPrincipal | undefined;
    const roles = principal?.roles ?? [];
    if (!required.some((r) => roles.includes(r))) {
      throw new ForbiddenException(
        `Requires one of the following roles: ${required.join(', ')}`,
      );
    }
    return true;
  }
}
