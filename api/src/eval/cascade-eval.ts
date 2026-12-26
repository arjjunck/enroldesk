import { shouldEscalateToDeep } from '../compliance/compliance.agent';
import { DEFAULT_TIER_MODELS } from '../llm/model-tier';
import { estimateCostUsd } from '../llm/pricing';

/**
 * Cascade evaluation harness.
 *
 * The compliance eval (compliance-eval.ts) scores the *deterministic* rules. The
 * multi-model cascade, by contrast, is an LLM-agent behaviour the deterministic
 * eval can't see. This harness answers the question that justifies the cascade:
 *
 *   Does triaging on the cheap fast tier lose concerns a deep review would catch,
 *   and how much does it save?
 *
 * It scores three strategies over a labelled scenario set:
 *   - fast-only    — always trust the cheap model (no escalation).
 *   - cascade      — the production rule: escalate only when warranted.
 *   - always-deep  — always run the expensive model (the quality ceiling).
 *
 * Each scenario carries a scripted fast-tier and deep-tier output plus a
 * ground-truth label. The deep output is the quality ceiling (a correct deep
 * review); `shouldFlag` says whether a concern genuinely exists. This is a
 * simulation of the orchestration mechanics and cost, not a live-model
 * measurement — it uses the *real* escalation rule (shouldEscalateToDeep) and
 * the *real* pricing table, so it guards against regressions in either.
 */

export interface ScenarioOutput {
  needsDeepReview: boolean;
  findings: { severity: 'info' | 'warning' | 'critical'; concern: string }[];
}

export interface CascadeScenario {
  name: string;
  /** Ground truth: does a correct (deep) review surface a concern here? */
  shouldFlag: boolean;
  fast: ScenarioOutput;
  deep: ScenarioOutput;
}

export type Strategy = 'fast-only' | 'cascade' | 'always-deep';

export const STRATEGIES: Strategy[] = ['fast-only', 'cascade', 'always-deep'];

/**
 * Representative token counts for one review (minimised summary + prior findings
 * in, a short structured object out). Used only to model relative cost — the
 * absolute dollars are illustrative, the ratios between strategies are the point.
 */
export const EVAL_INPUT_TOKENS = 800;
export const EVAL_OUTPUT_TOKENS = 150;

export interface StrategyScore {
  strategy: Strategy;
  /** Scenarios correctly flagged among those that should be flagged. */
  truePositives: number;
  shouldFlagTotal: number;
  /** Clean scenarios wrongly flagged. */
  falseFlags: number;
  cleanTotal: number;
  recall: number;
  falseFlagRate: number;
  fastCalls: number;
  deepCalls: number;
  costUsd: number;
}

export interface CascadeReport {
  scenarioCount: number;
  scores: Record<Strategy, StrategyScore>;
  /** cascade cost / always-deep cost (lower = bigger saving). */
  cascadeCostRatio: number;
  /** Fraction of the always-deep recall the cascade retains. */
  cascadeRecallRetention: number;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 1 : numerator / denominator;
}

const COST_FAST = estimateCostUsd(
  DEFAULT_TIER_MODELS.fast,
  EVAL_INPUT_TOKENS,
  EVAL_OUTPUT_TOKENS,
);
const COST_DEEP = estimateCostUsd(
  DEFAULT_TIER_MODELS.deep,
  EVAL_INPUT_TOKENS,
  EVAL_OUTPUT_TOKENS,
);

/** What a strategy actually did on one scenario: the output used + calls made. */
function runStrategy(
  strategy: Strategy,
  s: CascadeScenario,
): { used: ScenarioOutput; fastCalls: number; deepCalls: number } {
  switch (strategy) {
    case 'fast-only':
      return { used: s.fast, fastCalls: 1, deepCalls: 0 };
    case 'always-deep':
      return { used: s.deep, fastCalls: 0, deepCalls: 1 };
    case 'cascade': {
      if (shouldEscalateToDeep(s.fast)) {
        return { used: s.deep, fastCalls: 1, deepCalls: 1 };
      }
      return { used: s.fast, fastCalls: 1, deepCalls: 0 };
    }
  }
}

function scoreStrategy(
  strategy: Strategy,
  scenarios: CascadeScenario[],
): StrategyScore {
  let truePositives = 0;
  let shouldFlagTotal = 0;
  let falseFlags = 0;
  let cleanTotal = 0;
  let fastCalls = 0;
  let deepCalls = 0;

  for (const s of scenarios) {
    const { used, fastCalls: f, deepCalls: d } = runStrategy(strategy, s);
    fastCalls += f;
    deepCalls += d;
    const flagged = used.findings.length > 0;

    if (s.shouldFlag) {
      shouldFlagTotal += 1;
      if (flagged) {
        truePositives += 1;
      }
    } else {
      cleanTotal += 1;
      if (flagged) {
        falseFlags += 1;
      }
    }
  }

  return {
    strategy,
    truePositives,
    shouldFlagTotal,
    falseFlags,
    cleanTotal,
    recall: ratio(truePositives, shouldFlagTotal),
    falseFlagRate: ratio(falseFlags, cleanTotal),
    fastCalls,
    deepCalls,
    costUsd: fastCalls * COST_FAST + deepCalls * COST_DEEP,
  };
}

export function evaluateCascade(scenarios: CascadeScenario[]): CascadeReport {
  const scores = {
    'fast-only': scoreStrategy('fast-only', scenarios),
    cascade: scoreStrategy('cascade', scenarios),
    'always-deep': scoreStrategy('always-deep', scenarios),
  } satisfies Record<Strategy, StrategyScore>;

  return {
    scenarioCount: scenarios.length,
    scores,
    cascadeCostRatio: ratio(
      scores.cascade.costUsd,
      scores['always-deep'].costUsd,
    ),
    cascadeRecallRetention: ratio(
      scores.cascade.recall,
      scores['always-deep'].recall,
    ),
  };
}

export function formatCascadeReport(report: CascadeReport): string {
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const usd = (n: number) => `$${n.toFixed(5)}`;
  const lines = [
    `Cascade eval — ${report.scenarioCount} scenarios`,
    `  strategy      recall   false-flag   deep-calls   cost`,
  ];
  for (const strategy of STRATEGIES) {
    const s = report.scores[strategy];
    lines.push(
      `  ${strategy.padEnd(12)}  ${pct(s.recall).padStart(6)}   ${pct(
        s.falseFlagRate,
      ).padStart(9)}   ${String(s.deepCalls).padStart(10)}   ${usd(s.costUsd)}`,
    );
  }
  lines.push(
    `  cascade keeps ${pct(report.cascadeRecallRetention)} of deep recall at ${pct(
      report.cascadeCostRatio,
    )} of deep cost (saves ${pct(1 - report.cascadeCostRatio)})`,
  );
  return lines.join('\n');
}
