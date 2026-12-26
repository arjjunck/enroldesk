import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from '../applications/application.entity';
import { FindingCode } from '../compliance/compliance-finding.entity';
import type { DuplicateMatches } from '../compliance/rules/deterministic-rules';

/** Fixed evaluation time so age-based cases are reproducible. */
export const EVAL_NOW = new Date('2026-01-01T00:00:00Z');

const NO_DUPES: DuplicateMatches = {
  subscriberMatchIds: [],
  householdMatchIds: [],
};

/** A clean adult SNAP applicant in TX whose ZIP matches the state. */
function baseApplication(overrides: Partial<Application> = {}): Application {
  return {
    id: 'eval',
    providerId: 'eval-provider',
    firstName: 'Test',
    lastName: 'Person',
    dateOfBirth: '1985-04-12',
    email: null,
    phone: '+15125550123',
    addressLine1: '100 Main St',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    eligibilityProgram: EligibilityProgram.SNAP,
    status: ApplicationStatus.SUBMITTED,
    createdAt: EVAL_NOW,
    updatedAt: EVAL_NOW,
    ...overrides,
  };
}

export interface GoldenCase {
  name: string;
  application: Application;
  duplicates: DuplicateMatches;
  expected: FindingCode[];
}

function makeCase(
  name: string,
  overrides: Partial<Application>,
  expected: FindingCode[],
  duplicates: DuplicateMatches = NO_DUPES,
): GoldenCase {
  return {
    name,
    application: baseApplication(overrides),
    duplicates,
    expected,
  };
}

const dup = (over: Partial<DuplicateMatches>): DuplicateMatches => ({
  ...NO_DUPES,
  ...over,
});

/**
 * Golden dataset for the deterministic compliance rules: labelled inputs with
 * the finding codes a correct implementation must produce. Covers clean cases,
 * every rule in isolation, boundaries (age 18, ZIP borders, unresolvable ZIPs)
 * and combinations. Extend this as rules evolve — the eval is the regression net.
 */
export const GOLDEN_CASES: GoldenCase[] = [
  // --- clean / negative cases (no findings) ---
  makeCase('clean adult SNAP in TX', {}, []),
  makeCase(
    'clean adult Medicaid in NY',
    {
      state: 'NY',
      zipCode: '10001',
      eligibilityProgram: EligibilityProgram.MEDICAID,
    },
    [],
  ),
  makeCase(
    'clean adult SSI in CA',
    {
      state: 'CA',
      zipCode: '90001',
      eligibilityProgram: EligibilityProgram.SSI,
    },
    [],
  ),
  makeCase(
    'clean adult FPHA in FL',
    {
      state: 'FL',
      zipCode: '33101',
      eligibilityProgram: EligibilityProgram.FPHA,
    },
    [],
  ),
  makeCase(
    'clean adult veterans pension in WA',
    {
      state: 'WA',
      zipCode: '98101',
      eligibilityProgram: EligibilityProgram.VETERANS_PENSION,
    },
    [],
  ),
  makeCase(
    'clean adult with email in IL',
    {
      state: 'IL',
      zipCode: '60601',
      email: 'person@example.com',
    },
    [],
  ),
  makeCase('clean adult in AK', { state: 'AK', zipCode: '99501' }, []),
  makeCase('clean adult in HI', { state: 'HI', zipCode: '96801' }, []),

  // --- UNDER_18 + boundaries ---
  makeCase('child, well under 18', { dateOfBirth: '2015-06-01' }, [
    FindingCode.UNDER_18,
  ]),
  makeCase('teen, 17', { dateOfBirth: '2008-06-01' }, [FindingCode.UNDER_18]),
  makeCase(
    'exactly 18 on eval date (not flagged)',
    { dateOfBirth: '2008-01-01' },
    [],
  ),
  makeCase('one day short of 18 (flagged)', { dateOfBirth: '2008-01-02' }, [
    FindingCode.UNDER_18,
  ]),
  makeCase('just over 18', { dateOfBirth: '2007-12-31' }, []),
  makeCase('newborn', { dateOfBirth: '2025-12-01' }, [FindingCode.UNDER_18]),

  // --- ZIP_STATE_MISMATCH + boundaries ---
  makeCase('TX zip on CA application', { state: 'CA', zipCode: '78701' }, [
    FindingCode.ZIP_STATE_MISMATCH,
  ]),
  makeCase('NY zip on NJ application', { state: 'NJ', zipCode: '10001' }, [
    FindingCode.ZIP_STATE_MISMATCH,
  ]),
  makeCase('CA zip on NY application', { state: 'NY', zipCode: '90001' }, [
    FindingCode.ZIP_STATE_MISMATCH,
  ]),
  makeCase(
    'matching zip, lowercase state',
    { state: 'tx', zipCode: '78701' },
    [],
  ),
  makeCase(
    'unresolvable zip is not flagged',
    { state: 'TX', zipCode: '09001' },
    [],
  ),
  makeCase(
    '055 carve-out: MA zip on MA application',
    { state: 'MA', zipCode: '05501' },
    [],
  ),
  makeCase(
    '055 carve-out: MA zip on VT application',
    { state: 'VT', zipCode: '05501' },
    [FindingCode.ZIP_STATE_MISMATCH],
  ),

  // --- ELIGIBILITY_UNVERIFIED ---
  makeCase(
    'income program is unverified',
    {
      eligibilityProgram: EligibilityProgram.INCOME,
    },
    [FindingCode.ELIGIBILITY_UNVERIFIED],
  ),
  makeCase(
    'income program in CA',
    {
      state: 'CA',
      zipCode: '90001',
      eligibilityProgram: EligibilityProgram.INCOME,
    },
    [FindingCode.ELIGIBILITY_UNVERIFIED],
  ),
  makeCase('snap is not unverified', {}, []),
  makeCase(
    'medicaid is not unverified',
    {
      eligibilityProgram: EligibilityProgram.MEDICAID,
    },
    [],
  ),

  // --- DUPLICATE_SUBSCRIBER ---
  makeCase(
    'duplicate subscriber (one match)',
    {},
    [FindingCode.DUPLICATE_SUBSCRIBER],
    dup({ subscriberMatchIds: ['a'] }),
  ),
  makeCase(
    'duplicate subscriber (several matches)',
    {},
    [FindingCode.DUPLICATE_SUBSCRIBER],
    dup({ subscriberMatchIds: ['a', 'b', 'c'] }),
  ),

  // --- DUPLICATE_HOUSEHOLD ---
  makeCase(
    'duplicate household (one match)',
    {},
    [FindingCode.DUPLICATE_HOUSEHOLD],
    dup({ householdMatchIds: ['a'] }),
  ),
  makeCase(
    'duplicate household (several matches)',
    {},
    [FindingCode.DUPLICATE_HOUSEHOLD],
    dup({ householdMatchIds: ['a', 'b'] }),
  ),
  makeCase(
    'subscriber and household both match',
    {},
    [FindingCode.DUPLICATE_SUBSCRIBER, FindingCode.DUPLICATE_HOUSEHOLD],
    dup({ subscriberMatchIds: ['a'], householdMatchIds: ['a'] }),
  ),

  // --- combinations ---
  makeCase(
    'minor on an income program',
    {
      dateOfBirth: '2015-06-01',
      eligibilityProgram: EligibilityProgram.INCOME,
    },
    [FindingCode.UNDER_18, FindingCode.ELIGIBILITY_UNVERIFIED],
  ),
  makeCase(
    'minor with a ZIP mismatch',
    {
      dateOfBirth: '2010-02-02',
      state: 'CA',
      zipCode: '78701',
    },
    [FindingCode.UNDER_18, FindingCode.ZIP_STATE_MISMATCH],
  ),
  makeCase(
    'income + mismatch + duplicate subscriber',
    {
      state: 'CA',
      zipCode: '78701',
      eligibilityProgram: EligibilityProgram.INCOME,
    },
    [
      FindingCode.ZIP_STATE_MISMATCH,
      FindingCode.ELIGIBILITY_UNVERIFIED,
      FindingCode.DUPLICATE_SUBSCRIBER,
    ],
    dup({ subscriberMatchIds: ['a'] }),
  ),
  makeCase(
    'all five rules fire',
    {
      dateOfBirth: '2012-03-03',
      state: 'CA',
      zipCode: '78701',
      eligibilityProgram: EligibilityProgram.INCOME,
    },
    [
      FindingCode.UNDER_18,
      FindingCode.ZIP_STATE_MISMATCH,
      FindingCode.ELIGIBILITY_UNVERIFIED,
      FindingCode.DUPLICATE_SUBSCRIBER,
      FindingCode.DUPLICATE_HOUSEHOLD,
    ],
    dup({ subscriberMatchIds: ['a'], householdMatchIds: ['b'] }),
  ),

  // --- more clean cases across states to balance the set ---
  makeCase('clean adult in PA', { state: 'PA', zipCode: '19019' }, []),
  makeCase('clean adult in OH', { state: 'OH', zipCode: '43004' }, []),
  makeCase('clean adult in GA', { state: 'GA', zipCode: '30301' }, []),
  makeCase('clean adult in CO', { state: 'CO', zipCode: '80201' }, []),
  makeCase('clean adult in AZ', { state: 'AZ', zipCode: '85001' }, []),
  makeCase(
    'clean adult in MA (carve-out zone)',
    { state: 'MA', zipCode: '02101' },
    [],
  ),
  makeCase('clean adult in VT', { state: 'VT', zipCode: '05001' }, []),
];
