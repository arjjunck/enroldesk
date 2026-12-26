/**
 * The seed provider that every pre-tenancy row is backfilled onto by the expand
 * migration. A fixed UUID so the migration, the seed script and the tests all
 * refer to the same tenant. Once auth lands (4.3) real providers are created per
 * organization; this one remains the home for legacy/dev data.
 */
// A valid v4-shaped sentinel (version nibble 4, variant nibble 8) so it passes
// the same UUID validation the tenant guard applies to real provider ids.
export const DEFAULT_PROVIDER_ID = '00000000-0000-4000-8000-000000000001';
export const DEFAULT_PROVIDER_SLUG = 'default';
