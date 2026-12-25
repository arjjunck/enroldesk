import { MockDuplicateRegistry } from './mock-duplicate-registry';
import { MockEligibilityVerifier } from './mock-eligibility-verifier';
import {
  runDuplicateRegistryContract,
  runEligibilityVerifierContract,
} from './ports.contract';

// The mock adapters must honour the port contracts — the same suite a real
// HTTP adapter would run against.
runEligibilityVerifierContract(() => new MockEligibilityVerifier());
runDuplicateRegistryContract(() => new MockDuplicateRegistry());
