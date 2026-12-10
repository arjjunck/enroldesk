import {
  Application,
  EligibilityProgram,
} from '../../applications/application.entity';
import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from '../compliance-finding.entity';
import { zipToState } from './zip-state';

/** Ids of other applications that matched a duplicate check (computed in SQL). */
export interface DuplicateMatches {
  subscriberMatchIds: string[];
  householdMatchIds: string[];
}

export interface RuleContext {
  application: Application;
  /** Evaluation time — injectable so tests are deterministic. */
  now: Date;
  duplicates: DuplicateMatches;
}

/** A finding produced by a deterministic rule (PII-free message + data). */
export interface RuleFinding {
  code: FindingCode;
  severity: FindingSeverity;
  source: FindingSource.RULE;
  message: string;
  data: Record<string, unknown> | null;
}

/** Whole years between a YYYY-MM-DD date of birth and `now`. */
export function ageInYears(dateOfBirth: string, now: Date): number {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDelta = now.getUTCMonth() - dob.getUTCMonth();
  if (
    monthDelta < 0 ||
    (monthDelta === 0 && now.getUTCDate() < dob.getUTCDate())
  ) {
    age -= 1;
  }
  return age;
}

type Rule = (ctx: RuleContext) => RuleFinding | null;

const under18Rule: Rule = ({ application, now }) => {
  const age = ageInYears(application.dateOfBirth, now);
  if (age >= 18) {
    return null;
  }
  return {
    code: FindingCode.UNDER_18,
    severity: FindingSeverity.WARNING,
    source: FindingSource.RULE,
    message: `Applicant is under 18 (age ${age}); a guardian or minor-eligibility review is required.`,
    data: { age },
  };
};

const zipStateMismatchRule: Rule = ({ application }) => {
  const resolved = zipToState(application.zipCode);
  if (!resolved || resolved === application.state.toUpperCase()) {
    return null;
  }
  return {
    code: FindingCode.ZIP_STATE_MISMATCH,
    severity: FindingSeverity.WARNING,
    source: FindingSource.RULE,
    message: `ZIP prefix ${application.zipCode.slice(0, 3)} maps to ${resolved}, but the application state is ${application.state.toUpperCase()}.`,
    data: {
      zipPrefix: application.zipCode.slice(0, 3),
      resolvedState: resolved,
      state: application.state.toUpperCase(),
    },
  };
};

const duplicateSubscriberRule: Rule = ({ duplicates }) => {
  const ids = duplicates.subscriberMatchIds;
  if (ids.length === 0) {
    return null;
  }
  return {
    code: FindingCode.DUPLICATE_SUBSCRIBER,
    severity: FindingSeverity.CRITICAL,
    source: FindingSource.RULE,
    message: `Matches ${ids.length} other application(s) with the same subscriber identity (email or name + date of birth).`,
    data: { count: ids.length, applicationIds: ids },
  };
};

const duplicateHouseholdRule: Rule = ({ duplicates }) => {
  const ids = duplicates.householdMatchIds;
  if (ids.length === 0) {
    return null;
  }
  return {
    code: FindingCode.DUPLICATE_HOUSEHOLD,
    severity: FindingSeverity.WARNING,
    source: FindingSource.RULE,
    message: `${ids.length} other application(s) share this household address (one-benefit-per-household review).`,
    data: { count: ids.length, applicationIds: ids },
  };
};

const eligibilityUnverifiedRule: Rule = ({ application }) => {
  if (application.eligibilityProgram !== EligibilityProgram.INCOME) {
    return null;
  }
  return {
    code: FindingCode.ELIGIBILITY_UNVERIFIED,
    severity: FindingSeverity.INFO,
    source: FindingSource.RULE,
    message:
      'Income-based eligibility cannot be auto-verified from program enrollment; income documentation review is required.',
    data: { eligibilityProgram: application.eligibilityProgram },
  };
};

const RULES: readonly Rule[] = [
  under18Rule,
  zipStateMismatchRule,
  duplicateSubscriberRule,
  duplicateHouseholdRule,
  eligibilityUnverifiedRule,
];

/** Run every deterministic rule and collect the ones that fired. */
export function runDeterministicRules(ctx: RuleContext): RuleFinding[] {
  const findings: RuleFinding[] = [];
  for (const rule of RULES) {
    const finding = rule(ctx);
    if (finding) {
      findings.push(finding);
    }
  }
  return findings;
}
