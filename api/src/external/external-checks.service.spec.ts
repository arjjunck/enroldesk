import { FindingCode } from '../compliance/compliance-finding.entity';
import type { MinimisedApplication } from '../compliance/pii';
import { EligibilityProgram } from '../applications/application.entity';
import { ExternalChecksService } from './external-checks.service';
import { MockDuplicateRegistry } from './mock-duplicate-registry';
import { MockEligibilityVerifier } from './mock-eligibility-verifier';

const summary = (
  over: Partial<MinimisedApplication> = {},
): MinimisedApplication => ({
  applicationId: 'app-1',
  ageYears: 30,
  state: 'TX',
  zipPrefix: '787',
  eligibilityProgram: EligibilityProgram.SNAP,
  status: 'submitted',
  hasEmail: true,
  ...over,
});

const make = (
  eligibility: MockEligibilityVerifier,
  duplicates: MockDuplicateRegistry,
) => new ExternalChecksService(eligibility, duplicates);

const codes = (fs: { code: FindingCode }[]) => fs.map((f) => f.code);

describe('ExternalChecksService', () => {
  it('produces no findings for an eligible, non-duplicate applicant', async () => {
    const svc = make(
      new MockEligibilityVerifier(),
      new MockDuplicateRegistry(),
    );
    const findings = await svc.run(summary());
    expect(findings).toHaveLength(0);
  });

  it('flags a denied eligibility verdict', async () => {
    const svc = make(
      new MockEligibilityVerifier(),
      new MockDuplicateRegistry(),
    );
    const findings = await svc.run(
      summary({ eligibilityProgram: EligibilityProgram.MEDICAID }),
    );
    expect(codes(findings)).toContain(FindingCode.EXTERNAL_ELIGIBILITY_DENIED);
  });

  it('flags a cross-organization duplicate match', async () => {
    const svc = make(
      new MockEligibilityVerifier(),
      new MockDuplicateRegistry({ knownMatches: { 'app-1': 2 } }),
    );
    const findings = await svc.run(summary());
    const dup = findings.find((f) => f.code === FindingCode.EXTERNAL_DUPLICATE);
    expect(dup).toBeDefined();
    expect(dup?.data).toEqual({ matchCount: 2 });
  });

  it('degrades to an advisory finding when a check fails, without throwing', async () => {
    const svc = make(
      new MockEligibilityVerifier({ failWith: new Error('503') }),
      new MockDuplicateRegistry(),
    );
    const findings = await svc.run(summary());
    expect(codes(findings)).toContain(FindingCode.EXTERNAL_CHECK_UNAVAILABLE);
  });

  it('still runs the duplicate check when eligibility fails', async () => {
    const svc = make(
      new MockEligibilityVerifier({ failWith: new Error('down') }),
      new MockDuplicateRegistry({ knownMatches: { 'app-1': 1 } }),
    );
    const findings = await svc.run(summary());
    expect(codes(findings)).toContain(FindingCode.EXTERNAL_CHECK_UNAVAILABLE);
    expect(codes(findings)).toContain(FindingCode.EXTERNAL_DUPLICATE);
  });
});
