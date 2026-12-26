import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from 'jose';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { AuthPrincipal } from './auth.types';

/**
 * Verifies OIDC access tokens and maps their claims to an AuthPrincipal.
 *
 * Two verification paths, chosen by config:
 *   - OIDC_JWKS_URL set  -> RS256, keys fetched (and cached) from the IdP's JWKS
 *     endpoint. This is the production path (e.g. Keycloak's /certs).
 *   - AUTH_DEV_SECRET set -> HS256 with a shared secret. A dev/test shortcut so
 *     we can mint tokens without standing up an IdP. Never used in production.
 *
 * Issuer and audience, when configured, are checked on every token. Any
 * failure (bad signature, expiry, wrong issuer/audience, missing provider
 * claim) surfaces as 401.
 */
@Injectable()
export class AuthService {
  private jwks?: JWTVerifyGetKey;

  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  async verify(token: string): Promise<AuthPrincipal> {
    const { issuer, audience } = this.config;
    const options = {
      ...(issuer ? { issuer } : {}),
      ...(audience ? { audience } : {}),
    };

    let payload: JWTPayload;
    try {
      const { jwksUrl, devSecret } = this.config;
      if (jwksUrl) {
        this.jwks ??= createRemoteJWKSet(new URL(jwksUrl));
        ({ payload } = await jwtVerify(token, this.jwks, options));
      } else if (devSecret) {
        const key = new TextEncoder().encode(devSecret);
        ({ payload } = await jwtVerify(token, key, options));
      } else {
        // Config validation prevents this; guard against misconfiguration.
        throw new Error('no JWT verification method configured');
      }
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    return this.toPrincipal(payload);
  }

  private toPrincipal(payload: JWTPayload): AuthPrincipal {
    const providerId = payload.provider_id;
    if (typeof providerId !== 'string' || providerId.length === 0) {
      throw new UnauthorizedException('Token is missing the provider_id claim');
    }
    const roles = Array.isArray(payload.roles)
      ? payload.roles.filter((r): r is string => typeof r === 'string')
      : [];
    return {
      providerId,
      userId: typeof payload.sub === 'string' ? payload.sub : '',
      email: typeof payload.email === 'string' ? payload.email : undefined,
      roles,
    };
  }
}
