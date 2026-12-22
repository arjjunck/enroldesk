import { Application } from '../applications/application.entity';
import { ageInYears } from './rules/deterministic-rules';

/**
 * PII-minimised view of an application for the LLM agent.
 *
 * Direct identifiers never leave the service: no name, date of birth, email,
 * phone, street address or full ZIP. The model sees only the quasi-identifiers
 * it needs to reason about eligibility (age bucket, state, ZIP prefix, program),
 * which keeps applicant PII out of third-party requests (a hard rule).
 */
export interface MinimisedApplication {
  applicationId: string;
  ageYears: number;
  state: string;
  zipPrefix: string;
  eligibilityProgram: string;
  status: string;
  hasEmail: boolean;
}

export function minimiseApplicationForLlm(
  application: Application,
  now: Date,
): MinimisedApplication {
  return {
    applicationId: application.id,
    ageYears: ageInYears(application.dateOfBirth, now),
    state: application.state.toUpperCase(),
    zipPrefix: application.zipCode.slice(0, 3),
    eligibilityProgram: application.eligibilityProgram,
    status: application.status,
    hasEmail: application.email != null && application.email.length > 0,
  };
}
