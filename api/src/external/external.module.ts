import { Module } from '@nestjs/common';
import { ExternalChecksService } from './external-checks.service';
import { MockDuplicateRegistry } from './mock-duplicate-registry';
import { MockEligibilityVerifier } from './mock-eligibility-verifier';
import { DUPLICATE_REGISTRY, ELIGIBILITY_VERIFIER } from './ports';

/**
 * Third-party adapters (Phase 5.2). The ports are bound to mock adapters here;
 * swapping in real HTTP clients is a one-line change per provider and touches
 * nothing in the compliance domain (that's the point of the ports). The mocks
 * take their default (benign) configuration in the running app.
 */
@Module({
  providers: [
    ExternalChecksService,
    { provide: ELIGIBILITY_VERIFIER, useValue: new MockEligibilityVerifier() },
    { provide: DUPLICATE_REGISTRY, useValue: new MockDuplicateRegistry() },
  ],
  exports: [ExternalChecksService],
})
export class ExternalModule {}
