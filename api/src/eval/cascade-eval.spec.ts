import { shouldEscalateToDeep } from '../compliance/compliance.agent';
import {
  type CascadeScenario,
  EVAL_INPUT_TOKENS,
  EVAL_OUTPUT_TOKENS,
  evaluateCascade,
  type ScenarioOutput,
} from './cascade-eval';
import { DEFAULT_TIER_MODELS } from '../llm/model-tier';
import { estimateCostUsd } from '../llm/pricing';

const clean: ScenarioOutput = { needsDeepReview: false, findings: [] };
const unsure: ScenarioOutput = { needsDeepReview: true, findings: [] };
const flagged: ScenarioOutput = {
  needsDeepReview: false,
  findings: [{ severity: 'warning', concern: 'x' }],
};

// clean | fast catches | fast unsure (escalates) | fast confidently misses
const scenarios: CascadeScenario[] = [
  { name: 'clean', shouldFlag: false, fast: clean, deep: clean },
  { name: 'fast catches', shouldFlag: true, fast: flagged, deep: flagged },
  { name: 'fast unsure', shouldFlag: true, fast: unsure, deep: flagged },
  { name: 'fast misses', shouldFlag: true, fast: clean, deep: flagged },
];

describe('shouldEscalateToDeep', () => {
  it('escalates on a raised concern or a low-confidence flag, else not', () => {
    expect(shouldEscalateToDeep(clean)).toBe(false);
    expect(shouldEscalateToDeep(unsure)).toBe(true);
    expect(shouldEscalateToDeep(flagged)).toBe(true);
  });
});

describe('evaluateCascade', () => {
  const report = evaluateCascade(scenarios);

  it('shows fast-only trading recall for cost', () => {
    // fast-only only catches the one scenario where fast itself raised a finding.
    expect(report.scores['fast-only'].recall).toBeCloseTo(1 / 3, 6);
    expect(report.scores['fast-only'].deepCalls).toBe(0);
  });

  it('cascade catches everything except the confident miss', () => {
    // Escalates on "fast catches" (finding) and "fast unsure" (needsDeepReview);
    // the confident miss is never escalated, so it is lost.
    expect(report.scores.cascade.recall).toBeCloseTo(2 / 3, 6);
    expect(report.scores.cascade.deepCalls).toBe(2);
  });

  it('always-deep is the recall ceiling', () => {
    expect(report.scores['always-deep'].recall).toBe(1);
    expect(report.scores['always-deep'].deepCalls).toBe(4);
  });

  it('models cost from the real pricing table and tier mapping', () => {
    const costFast = estimateCostUsd(
      DEFAULT_TIER_MODELS.fast,
      EVAL_INPUT_TOKENS,
      EVAL_OUTPUT_TOKENS,
    );
    const costDeep = estimateCostUsd(
      DEFAULT_TIER_MODELS.deep,
      EVAL_INPUT_TOKENS,
      EVAL_OUTPUT_TOKENS,
    );
    // cascade: 4 fast calls + 2 escalations to deep.
    expect(report.scores.cascade.costUsd).toBeCloseTo(
      4 * costFast + 2 * costDeep,
      9,
    );
    expect(report.cascadeCostRatio).toBeCloseTo(
      report.scores.cascade.costUsd / report.scores['always-deep'].costUsd,
      9,
    );
  });

  it('counts false flags against clean scenarios only', () => {
    // Our clean scenario never flags under any strategy here.
    for (const strategy of ['fast-only', 'cascade', 'always-deep'] as const) {
      expect(report.scores[strategy].falseFlags).toBe(0);
      expect(report.scores[strategy].cleanTotal).toBe(1);
    }
  });
});
