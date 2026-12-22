import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from '../applications/application.entity';
import { FindingCode } from '../compliance/compliance-finding.entity';
import type { DuplicateMatches } from '../compliance/rules/deterministic-rules';
import { evaluate } from './compliance-eval';
import { type GoldenCase } from './golden-dataset';

const NOW = new Date('2026-01-01T00:00:00Z');
const NO_DUPES: DuplicateMatches = {
  subscriberMatchIds: [],
  householdMatchIds: [],
};

function application(overrides: Partial<Application>): Application {
  return {
    id: 'x',
    firstName: 'T',
    lastName: 'P',
    dateOfBirth: '1985-04-12',
    email: null,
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

function gcase(
  name: string,
  overrides: Partial<Application>,
  expected: FindingCode[],
): GoldenCase {
  return {
    name,
    application: application(overrides),
    duplicates: NO_DUPES,
    expected,
  };
}

describe('evaluate', () => {
  it('computes micro-averaged precision/recall across cases', () => {
    const report = evaluate(
      [
        gcase('clean', {}, []), // predicted [] vs [] -> nothing
        gcase('minor ok', { dateOfBirth: '2015-01-01' }, [
          FindingCode.UNDER_18,
        ]), // tp 1
        gcase('minor + missing expectation', { dateOfBirth: '2015-01-01' }, [
          FindingCode.UNDER_18,
          FindingCode.ZIP_STATE_MISMATCH, // rule won't produce -> fn 1 (tp 1)
        ]),
        gcase('false positive', { dateOfBirth: '2015-01-01' }, []), // predicted UNDER_18 not expected -> fp 1
      ],
      NOW,
    );

    expect(report.totals).toEqual({ tp: 2, fp: 1, fn: 1 });
    expect(report.precision).toBeCloseTo(2 / 3, 6);
    expect(report.recall).toBeCloseTo(2 / 3, 6);
  });

  it('treats a dataset with no expected findings as perfect', () => {
    const report = evaluate([gcase('clean', {}, [])], NOW);
    expect(report.precision).toBe(1);
    expect(report.recall).toBe(1);
    expect(report.f1).toBe(1);
  });
});
