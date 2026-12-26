/**
 * The authenticated caller, resolved from a verified OIDC token (oidc mode) or
 * synthesised from the X-Provider-Id header (header mode, local dev only).
 */
export interface AuthPrincipal {
  /** Tenant the caller acts for (the `provider_id` claim). */
  providerId: string;
  /** Stable user id (the token `sub`), or 'dev' in header mode. */
  userId: string;
  /** User email, when the token carries one. */
  email?: string;
  /** Roles granted to the user (the `roles` claim). */
  roles: string[];
}

/** Request property the auth/tenant guard writes the principal onto. */
export const PRINCIPAL_KEY = 'authPrincipal';
