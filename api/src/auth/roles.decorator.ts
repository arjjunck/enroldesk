import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'requiredRoles';

/**
 * Restrict a route to callers holding at least one of these roles. Enforced by
 * RolesGuard. A route with no `@Roles()` is open to any authenticated tenant
 * user. AI never decides anything here — roles gate which *humans* may act.
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
