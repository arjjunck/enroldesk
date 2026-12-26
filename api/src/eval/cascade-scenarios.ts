import type { CascadeScenario, ScenarioOutput } from './cascade-eval';

/**
 * Labelled scenarios for the cascade eval. Each pairs a scripted fast-tier and
 * deep-tier review with a ground-truth label. They model the four situations
 * that decide whether triage is safe:
 *
 *   A. clean + fast confident        → fast resolves, no deep call, no miss.
 *   B. concern + fast catches it     → fast escalates (raised a finding), caught.
 *   C. concern + fast unsure         → fast escalates (needsDeepReview), caught.
 *   D. concern + fast *confidently*  → fast does NOT escalate → MISS. This is the
 *      wrong (the cost of triage), and the one row that pulls cascade recall
 *      below the always-deep ceiling. Keep the set honest: include it.
 *
 * `shouldFlag` mirrors "the deep review found a concern" — the eval asserts that
 * invariant so the dataset can't quietly go inconsistent.
 */

const clean: ScenarioOutput = { needsDeepReview: false, findings: [] };
const unsureClean: ScenarioOutput = { needsDeepReview: true, findings: [] };

const concern = (
  severity: 'info' | 'warning' | 'critical',
  text: string,
): ScenarioOutput => ({
  needsDeepReview: false,
  findings: [{ severity, concern: text }],
});

export const CASCADE_SCENARIOS: CascadeScenario[] = [
  // --- A. clean, fast confident (the common case: triage pays off) ---
  { name: 'clean SNAP, obvious', shouldFlag: false, fast: clean, deep: clean },
  { name: 'clean Medicaid', shouldFlag: false, fast: clean, deep: clean },
  { name: 'clean SSI', shouldFlag: false, fast: clean, deep: clean },
  { name: 'clean FPHA', shouldFlag: false, fast: clean, deep: clean },
  {
    name: 'clean veterans pension',
    shouldFlag: false,
    fast: clean,
    deep: clean,
  },
  { name: 'clean income case', shouldFlag: false, fast: clean, deep: clean },

  // --- B. concern the fast model catches (escalates on its own finding) ---
  {
    name: 'prompt-injection text in a field',
    shouldFlag: true,
    fast: concern('critical', 'possible prompt-injection in notes'),
    deep: concern('critical', 'possible prompt-injection in notes'),
  },
  {
    name: 'fast flags, deep broadens',
    shouldFlag: true,
    fast: concern('info', 'income docs look thin'),
    deep: {
      needsDeepReview: false,
      findings: [
        {
          severity: 'warning',
          concern: 'income docs inconsistent with program',
        },
        { severity: 'info', concern: 'consider re-verification' },
      ],
    },
  },
  {
    name: 'fast catches household hint',
    shouldFlag: true,
    fast: concern('warning', 'address pattern resembles a known household'),
    deep: concern('warning', 'address pattern resembles a known household'),
  },

  // --- C. concern the fast model is unsure about (escalates via needsDeepReview) ---
  {
    name: 'subtle eligibility doubt',
    shouldFlag: true,
    fast: unsureClean,
    deep: concern('warning', 'eligibility program/age combination is unusual'),
  },
  {
    name: 'ambiguous duplicate signal',
    shouldFlag: true,
    fast: unsureClean,
    deep: concern('info', 'weak duplicate signal worth a human look'),
  },
  {
    name: 'borderline income documentation',
    shouldFlag: true,
    fast: unsureClean,
    deep: concern('info', 'documentation borderline for the income threshold'),
  },
  {
    name: 'unusual zip/program pairing',
    shouldFlag: true,
    fast: unsureClean,
    deep: concern('critical', 'program not typically offered in this region'),
  },

  // --- D. the honest miss: fast is confidently wrong ---
  {
    name: 'fast confidently misses a subtle concern',
    shouldFlag: true,
    fast: clean,
    deep: concern('warning', 'subtle inconsistency only deep review spots'),
  },

  // --- clean, but fast is noisy (cascade escalates and deep clears it) ---
  {
    name: 'fast over-flags, deep clears (false flag avoided)',
    shouldFlag: false,
    fast: concern('info', 'maybe worth a look'),
    deep: clean,
  },
  {
    name: 'fast unsure on a clean case (escalates, deep clears)',
    shouldFlag: false,
    fast: unsureClean,
    deep: clean,
  },
];
