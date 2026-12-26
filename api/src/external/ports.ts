import type { MinimisedApplication } from '../compliance/pii';

/**
 * Ports (hexagonal architecture) for the third-party systems the compliance
 * pipeline consults. The domain depends on these interfaces, never on a
 * concrete HTTP client — so a mock swaps in for tests and local dev, and a real
 * adapter can be dropped in later without touching ComplianceService.
 *
 * Inputs are the already-PII-minimised application view: direct identifiers
 * never leave the service to a third party (a hard rule).
 */

/** DI tokens — interfaces don't exist at runtime, so we inject by token. */
export const ELIGIBILITY_VERIFIER = Symbol('ELIGIBILITY_VERIFIER');
export const DUPLICATE_REGISTRY = Symbol('DUPLICATE_REGISTRY');

export type EligibilityStatus = 'eligible' | 'denied' | 'indeterminate';

export interface EligibilityVerdict {
  status: EligibilityStatus;
  /** PII-free reason, safe to store in a finding. */
  reason?: string;
}

/** External benefits authority that confirms program eligibility. */
export interface EligibilityVerifier {
  verify(input: MinimisedApplication): Promise<EligibilityVerdict>;
}

export interface DuplicateVerdict {
  /** How many records a cross-organization registry matched. */
  matchCount: number;
}

/** External, cross-organization duplicate-enrollment registry. */
export interface DuplicateRegistry {
  check(input: MinimisedApplication): Promise<DuplicateVerdict>;
}
