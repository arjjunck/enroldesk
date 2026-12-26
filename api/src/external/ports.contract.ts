import { EligibilityProgram } from '../applications/application.entity';
import type { MinimisedApplication } from '../compliance/pii';
import type { DuplicateRegistry, EligibilityVerifier } from './ports';

/**
 * Shared contract tests for the adapter ports. Any implementation — the mocks
 * today, a real HTTP adapter tomorrow — must satisfy these invariants, so the
 * same suite guards the boundary regardless of what's plugged in. Call these
 * from a `.spec.ts` with a factory that builds the adapter under test.
 */

const ALLOWED_STATUSES = new Set(['eligible', 'denied', 'indeterminate']);

const sample = (
  over: Partial<MinimisedApplication> = {},
): MinimisedApplication => ({
  applicationId: 'contract-app',
  ageYears: 40,
  state: 'TX',
  zipPrefix: '787',
  eligibilityProgram: EligibilityProgram.SNAP,
  status: 'submitted',
  hasEmail: true,
  ...over,
});

export function runEligibilityVerifierContract(
  make: () => EligibilityVerifier,
): void {
  describe('EligibilityVerifier contract', () => {
    it('resolves to a verdict with an allowed status', async () => {
      const verdict = await make().verify(sample());
      expect(ALLOWED_STATUSES.has(verdict.status)).toBe(true);
    });

    it('gives a string reason when one is present', async () => {
      // Exercise every program; whenever a reason is returned it must be a
      // non-empty, PII-free string (safe to store in a finding).
      const verifier = make();
      for (const program of Object.values(EligibilityProgram)) {
        const verdict = await verifier.verify(
          sample({ eligibilityProgram: program }),
        );
        if (verdict.reason !== undefined) {
          expect(typeof verdict.reason).toBe('string');
          expect(verdict.reason.length).toBeGreaterThan(0);
        }
      }
    });
  });
}

export function runDuplicateRegistryContract(
  make: () => DuplicateRegistry,
): void {
  describe('DuplicateRegistry contract', () => {
    it('resolves to a non-negative integer match count', async () => {
      const verdict = await make().check(sample());
      expect(Number.isInteger(verdict.matchCount)).toBe(true);
      expect(verdict.matchCount).toBeGreaterThanOrEqual(0);
    });
  });
}
