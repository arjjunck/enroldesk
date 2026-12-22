import { evaluate, formatReport } from '../src/eval/compliance-eval';
import { EVAL_NOW, GOLDEN_CASES } from '../src/eval/golden-dataset';

/**
 * Compliance eval — runs the deterministic rules over the golden dataset and
 * gates on precision/recall. This is a regression net, not a unit test: it fails
 * CI if a rule change drops accuracy below the thresholds. Run with
 * `npm run eval:compliance`.
 */
const MIN_PRECISION = 0.9;
const MIN_RECALL = 0.9;

describe('Compliance eval (golden dataset)', () => {
  const report = evaluate(GOLDEN_CASES, EVAL_NOW);

  it('prints the report and meets the accuracy thresholds', () => {
    // eslint-disable-next-line no-console -- the report is the point of the eval
    console.log(`\n${formatReport(report)}\n`);

    expect(GOLDEN_CASES.length).toBeGreaterThanOrEqual(40);
    expect(report.precision).toBeGreaterThanOrEqual(MIN_PRECISION);
    expect(report.recall).toBeGreaterThanOrEqual(MIN_RECALL);
  });
});
