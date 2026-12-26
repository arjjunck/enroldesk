import { Injectable } from '@nestjs/common';
import type { MinimisedApplication } from '../compliance/pii';
import type { DuplicateRegistry, DuplicateVerdict } from './ports';

export interface MockDuplicateOptions {
  /**
   * Application ids the external registry "knows" as cross-organization
   * duplicates, mapped to a match count. Empty by default, so standard
   * applicants come back clean (no false positives in tests or local dev).
   */
  knownMatches?: Record<string, number>;
  /** Simulated network latency (ms). */
  latencyMs?: number;
  /** Force every call to reject — for exercising the resilience layer. */
  failWith?: Error;
}

/**
 * In-process stand-in for an external cross-organization duplicate registry
 * (e.g. a shared benefits fraud registry). Returns match counts only — never
 * other organizations' applicant data. Deterministic, with latency/failure
 * simulation for resilience tests.
 */
@Injectable()
export class MockDuplicateRegistry implements DuplicateRegistry {
  private readonly knownMatches: Record<string, number>;
  private readonly latencyMs: number;
  private readonly failWith?: Error;

  constructor(options: MockDuplicateOptions = {}) {
    this.knownMatches = options.knownMatches ?? {};
    this.latencyMs = options.latencyMs ?? 0;
    this.failWith = options.failWith;
  }

  async check(input: MinimisedApplication): Promise<DuplicateVerdict> {
    if (this.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this.latencyMs));
    }
    if (this.failWith) {
      throw this.failWith;
    }
    return { matchCount: this.knownMatches[input.applicationId] ?? 0 };
  }
}
