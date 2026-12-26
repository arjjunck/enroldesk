import { CASCADE_SCENARIOS } from '../src/eval/cascade-scenarios';
import { evaluateCascade, formatCascadeReport } from '../src/eval/cascade-eval';

/**
 * Cascade eval — scores fast-only / cascade / always-deep over the labelled
 * scenario set and gates on the cascade staying worth it: it must keep recall
 * near the always-deep ceiling while cutting cost meaningfully. A change that
 * makes the escalation rule too eager (cost creeps toward always-deep) or too
 * timid (recall drops) turns this red. Runs under `npm run eval:compliance`
 * (or `npm run eval:cascade`).
 */

// The cascade is allowed to miss a little vs the always-deep ceiling (the cost
// of cheap triage), but must stay strong and must save real money.
const MIN_CASCADE_RECALL = 0.85;
const MAX_CASCADE_COST_RATIO = 0.8; // must save at least 20% vs always-deep

describe('Cascade eval (strategy comparison)', () => {
  const report = evaluateCascade(CASCADE_SCENARIOS);

  it('keeps the scenario labels consistent with the deep ground truth', () => {
    for (const s of CASCADE_SCENARIOS) {
      expect(s.shouldFlag).toBe(s.deep.findings.length > 0);
    }
  });

  it('prints the comparison and holds the recall/cost guarantees', () => {
    // eslint-disable-next-line no-console -- the report is the point of the eval
    console.log(`\n${formatCascadeReport(report)}\n`);

    expect(report.scenarioCount).toBeGreaterThanOrEqual(12);

    // always-deep is the ceiling; cascade is measured against it.
    expect(report.scores['always-deep'].recall).toBe(1);

    // The cascade stays close to the ceiling...
    expect(report.scores.cascade.recall).toBeGreaterThanOrEqual(
      MIN_CASCADE_RECALL,
    );
    // ...and strictly beats blindly trusting the cheap model.
    expect(report.scores.cascade.recall).toBeGreaterThan(
      report.scores['fast-only'].recall,
    );
    // ...without adding the false flags a noisy fast-only pass would.
    expect(report.scores.cascade.falseFlagRate).toBeLessThanOrEqual(
      report.scores['fast-only'].falseFlagRate,
    );

    // And it pays for itself: materially cheaper than always-deep.
    expect(report.cascadeCostRatio).toBeLessThanOrEqual(MAX_CASCADE_COST_RATIO);
  });
});
