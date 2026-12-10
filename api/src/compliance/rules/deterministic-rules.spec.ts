import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from '../../applications/application.entity';
import { FindingCode } from '../compliance-finding.entity';
import {
  ageInYears,
  runDeterministicRules,
  type DuplicateMatches,
} from './deterministic-rules';

const NOW = new Date('2026-01-01T00:00:00Z');
const NO_DUPES: DuplicateMatches = {
  subscriberMatchIds: [],
  householdMatchIds: [],
};

function app(overrides: Partial<Application> = {}): Application {
  return {
    id: 'app-1',
    firstName: 'Maria',
    lastName: 'Lopez',
    dateOfBirth: '1985-04-12',
    email: 'maria@example.com',
    phone: '+15125550123',
    addressLine1: '100 Main St',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    eligibilityProgram: EligibilityProgram.SNAP,
    status: ApplicationStatus.SUBMITTED,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function codes(
  overrides: Partial<Application>,
  dupes = NO_DUPES,
): FindingCode[] {
  return runDeterministicRules({
    application: app(overrides),
    now: NOW,
    duplicates: dupes,
  }).map((f) => f.code);
}

describe('ageInYears', () => {
  it('counts whole years and respects the birthday boundary', () => {
    expect(ageInYears('2008-01-01', NOW)).toBe(18);
    expect(ageInYears('2008-01-02', NOW)).toBe(17); // birthday not yet reached
    expect(ageInYears('2009-06-15', NOW)).toBe(16);
  });
});

describe('runDeterministicRules', () => {
  it('produces no findings for a clean adult SNAP application', () => {
    expect(codes({})).toEqual([]);
  });

  it('flags an under-18 applicant', () => {
    expect(codes({ dateOfBirth: '2012-05-01' })).toContain(
      FindingCode.UNDER_18,
    );
  });

  it('flags a ZIP/state mismatch and not a matching pair', () => {
    expect(codes({ state: 'CA', zipCode: '78701' })).toContain(
      FindingCode.ZIP_STATE_MISMATCH,
    );
    expect(codes({ state: 'TX', zipCode: '78701' })).not.toContain(
      FindingCode.ZIP_STATE_MISMATCH,
    );
  });

  it('does not flag a ZIP it cannot resolve', () => {
    expect(codes({ state: 'TX', zipCode: '09001' })).not.toContain(
      FindingCode.ZIP_STATE_MISMATCH,
    );
  });

  it('flags income-based eligibility as unverified', () => {
    expect(codes({ eligibilityProgram: EligibilityProgram.INCOME })).toContain(
      FindingCode.ELIGIBILITY_UNVERIFIED,
    );
    expect(
      codes({ eligibilityProgram: EligibilityProgram.MEDICAID }),
    ).not.toContain(FindingCode.ELIGIBILITY_UNVERIFIED);
  });

  it('flags duplicate subscriber and household when matches exist', () => {
    const result = codes(
      {},
      {
        subscriberMatchIds: ['app-2'],
        householdMatchIds: ['app-2', 'app-3'],
      },
    );
    expect(result).toContain(FindingCode.DUPLICATE_SUBSCRIBER);
    expect(result).toContain(FindingCode.DUPLICATE_HOUSEHOLD);
  });

  it('never emits a decision — only known finding codes', () => {
    const allCodes = runDeterministicRules({
      application: app({
        dateOfBirth: '2012-05-01',
        state: 'CA',
        eligibilityProgram: EligibilityProgram.INCOME,
      }),
      now: NOW,
      duplicates: { subscriberMatchIds: ['x'], householdMatchIds: ['y'] },
    }).map((f) => f.code);
    const known = new Set(Object.values(FindingCode));
    for (const c of allCodes) {
      expect(known.has(c)).toBe(true);
    }
  });

  it('keeps finding messages free of direct identifiers', () => {
    const findings = runDeterministicRules({
      application: app({ dateOfBirth: '2012-05-01' }),
      now: NOW,
      duplicates: NO_DUPES,
    });
    for (const f of findings) {
      expect(f.message).not.toContain('Maria');
      expect(f.message).not.toContain('Lopez');
      expect(f.message).not.toContain('maria@example.com');
      expect(f.message).not.toContain('100 Main St');
    }
  });
});
