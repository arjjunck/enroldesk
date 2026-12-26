import { Injectable } from '@nestjs/common';
import { EligibilityProgram } from '../applications/application.entity';
import type { MinimisedApplication } from '../compliance/pii';
import type { EligibilityVerifier, EligibilityVerdict } from './ports';

export interface MockEligibilityOptions {
  /**
   * Programs the external authority can't confirm in the mock (→ denied). These
   * stand in for programs that in reality require a cross-agency lookup. SNAP is
   * deliberately NOT here, so standard SNAP applicants verify cleanly.
   */
  deniedPrograms?: EligibilityProgram[];
  /** Simulated network latency (ms). */
  latencyMs?: number;
  /** Force every call to reject — for exercising the resilience layer. */
  failWith?: Error;
}

const DEFAULT_DENIED = [
  EligibilityProgram.MEDICAID,
  EligibilityProgram.VETERANS_PENSION,
];

/**
 * In-process stand-in for an external eligibility-verification service. Behaves
 * deterministically so tests are stable, and can simulate latency and hard
 * failures to exercise the circuit breaker. Receives only the PII-minimised
 * view — no direct identifiers leave the service.
 */
@Injectable()
export class MockEligibilityVerifier implements EligibilityVerifier {
  private readonly denied: Set<string>;
  private readonly latencyMs: number;
  private readonly failWith?: Error;

  constructor(options: MockEligibilityOptions = {}) {
    this.denied = new Set(options.deniedPrograms ?? DEFAULT_DENIED);
    this.latencyMs = options.latencyMs ?? 0;
    this.failWith = options.failWith;
  }

  async verify(input: MinimisedApplication): Promise<EligibilityVerdict> {
    if (this.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this.latencyMs));
    }
    if (this.failWith) {
      throw this.failWith;
    }
    if (this.denied.has(input.eligibilityProgram)) {
      return {
        status: 'denied',
        reason: `External authority could not confirm enrollment for program "${input.eligibilityProgram}".`,
      };
    }
    return { status: 'eligible' };
  }
}
