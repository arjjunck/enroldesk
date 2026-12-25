import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from '../compliance/compliance-finding.entity';
import type { MinimisedApplication } from '../compliance/pii';
import type { DraftFinding } from '../compliance/compliance.types';
import { CircuitBreaker } from './resilience/circuit-breaker';
import {
  DUPLICATE_REGISTRY,
  ELIGIBILITY_VERIFIER,
  type DuplicateRegistry,
  type EligibilityVerifier,
} from './ports';

const BREAKER_OPTIONS = {
  timeoutMs: 2_000,
  maxRetries: 2,
  backoffMs: 100,
  failureThreshold: 3,
  cooldownMs: 30_000,
};

/**
 * Consults the external eligibility verifier and duplicate registry and turns
 * their verdicts into findings. Each dependency sits behind its own circuit
 * breaker (timeout + retry + fast-fail).
 *
 * Crucially this never throws: if an external check fails (or its breaker is
 * open), the pipeline still returns a result and records an advisory
 * EXTERNAL_CHECK_UNAVAILABLE finding. External systems are best-effort signals,
 * not a reason to fail an applicant's compliance run — and findings are
 * advisory anyway (a human decides).
 */
@Injectable()
export class ExternalChecksService {
  private readonly logger = new Logger(ExternalChecksService.name);
  private readonly eligibilityBreaker = new CircuitBreaker(
    'eligibility-verifier',
    BREAKER_OPTIONS,
  );
  private readonly duplicateBreaker = new CircuitBreaker(
    'duplicate-registry',
    BREAKER_OPTIONS,
  );

  constructor(
    @Inject(ELIGIBILITY_VERIFIER)
    private readonly eligibility: EligibilityVerifier,
    @Inject(DUPLICATE_REGISTRY)
    private readonly duplicates: DuplicateRegistry,
  ) {}

  async run(summary: MinimisedApplication): Promise<DraftFinding[]> {
    const findings: DraftFinding[] = [];

    await this.safely('eligibility verifier', findings, async () => {
      const verdict = await this.eligibilityBreaker.execute(() =>
        this.eligibility.verify(summary),
      );
      if (verdict.status === 'denied') {
        findings.push({
          code: FindingCode.EXTERNAL_ELIGIBILITY_DENIED,
          severity: FindingSeverity.CRITICAL,
          source: FindingSource.EXTERNAL,
          message:
            verdict.reason ??
            'External eligibility verifier denied program enrollment.',
          data: { eligibilityProgram: summary.eligibilityProgram },
        });
      }
    });

    await this.safely('duplicate registry', findings, async () => {
      const verdict = await this.duplicateBreaker.execute(() =>
        this.duplicates.check(summary),
      );
      if (verdict.matchCount > 0) {
        findings.push({
          code: FindingCode.EXTERNAL_DUPLICATE,
          severity: FindingSeverity.WARNING,
          source: FindingSource.EXTERNAL,
          message: `External duplicate registry matched ${verdict.matchCount} record(s) in other organizations.`,
          data: { matchCount: verdict.matchCount },
        });
      }
    });

    return findings;
  }

  /** Run one external check; on failure, degrade to an advisory finding. */
  private async safely(
    label: string,
    findings: DraftFinding[],
    fn: () => Promise<void>,
  ): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.logger.warn(
        `External check "${label}" unavailable: ${err instanceof Error ? err.message : String(err)}`,
      );
      findings.push({
        code: FindingCode.EXTERNAL_CHECK_UNAVAILABLE,
        severity: FindingSeverity.INFO,
        source: FindingSource.EXTERNAL,
        message: `The ${label} could not be reached; this check was skipped and should be retried.`,
        data: { check: label },
      });
    }
  }
}
