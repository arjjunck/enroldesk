/**
 * Auth configuration, resolved from the environment at module-init time.
 *
 * Why not read this straight from ConfigService? `ConfigModule.forRoot()`
 * snapshots and validates `process.env` when `app.module.ts` is first imported,
 * which in tests is before a spec's `beforeAll` can flip `AUTH_MODE`. Providing
 * it through a `useFactory` means the factory runs when each app is
 * initialised, so it always reflects the current environment — which is what
 * lets the OIDC e2e boot in oidc mode while the other specs stay in header mode.
 *
 * env.validation still validates these variables at real startup (main.ts).
 */
export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export type AuthMode = 'header' | 'oidc';

export interface AuthConfig {
  mode: AuthMode;
  issuer?: string;
  audience?: string;
  jwksUrl?: string;
  devSecret?: string;
}

export function authConfigFromEnv(): AuthConfig {
  const mode: AuthMode = process.env.AUTH_MODE === 'oidc' ? 'oidc' : 'header';
  return {
    mode,
    issuer: process.env.OIDC_ISSUER,
    audience: process.env.OIDC_AUDIENCE,
    jwksUrl: process.env.OIDC_JWKS_URL,
    devSecret: process.env.AUTH_DEV_SECRET,
  };
}
