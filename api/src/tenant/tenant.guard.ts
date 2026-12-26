import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { Repository } from 'typeorm';
import { AUTH_CONFIG, type AuthConfig } from '../auth/auth.config';
import { AuthService } from '../auth/auth.service';
import { AuthPrincipal, PRINCIPAL_KEY } from '../auth/auth.types';
import { Provider } from '../providers/provider.entity';

/** Request property the guard writes the resolved provider id onto. */
export const PROVIDER_ID_KEY = 'providerId';

/** Dev roles granted in header mode so local work isn't blocked by `@Roles()`. */
const HEADER_MODE_ROLES = ['staff', 'admin'];

/**
 * Resolves the current tenant (and, in oidc mode, the user + roles) for a
 * request and stores it for `@ProviderId()` / `@CurrentUser()` to read.
 *
 * Two modes (AUTH_MODE):
 *   - `header` (local dev / tests): trust the `X-Provider-Id` header. There is
 *     no real user, so a dev principal with staff+admin roles is synthesised.
 *   - `oidc`: require a verified Bearer JWT. The provider, user and roles come
 *     from the token's claims — the header is ignored and cannot be spoofed.
 *
 * Either way the provider must exist; the result is identical downstream, so
 * nothing past this guard knows or cares which mode produced the principal.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    @InjectRepository(Provider)
    private readonly providers: Repository<Provider>,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      [key: string]: unknown;
    }>();

    const principal =
      this.authConfig.mode === 'oidc'
        ? await this.fromToken(req.headers)
        : this.fromHeader(req.headers);

    if (!isUUID(principal.providerId)) {
      throw new BadRequestException('provider id must be a UUID');
    }
    const exists = await this.providers.existsBy({ id: principal.providerId });
    if (!exists) {
      throw new ForbiddenException('Unknown provider');
    }

    req[PROVIDER_ID_KEY] = principal.providerId;
    req[PRINCIPAL_KEY] = principal;
    return true;
  }

  private fromHeader(
    headers: Record<string, string | string[] | undefined>,
  ): AuthPrincipal {
    const raw = headers['x-provider-id'];
    const providerId = Array.isArray(raw) ? raw[0] : raw;
    if (!providerId || !isUUID(providerId)) {
      throw new BadRequestException(
        'X-Provider-Id header is required and must be a UUID',
      );
    }
    return {
      providerId,
      userId: 'dev',
      roles: HEADER_MODE_ROLES,
    };
  }

  private async fromToken(
    headers: Record<string, string | string[] | undefined>,
  ): Promise<AuthPrincipal> {
    const raw = headers['authorization'];
    const header = Array.isArray(raw) ? raw[0] : raw;
    const [scheme, token] = header?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedException('Bearer token required');
    }
    return this.auth.verify(token);
  }
}
