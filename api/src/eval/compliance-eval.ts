import { FindingCode } from '../compliance/compliance-finding.entity';
import { runDeterministicRules } from '../compliance/rules/deterministic-rules';
import { type GoldenCase } from './golden-dataset';

export interface CaseResult {
  name: string;
  expected: FindingCode[];
  predicted: FindingCode[];
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
}

export interface EvalReport {
  cases: CaseResult[];
  totals: { tp: number; fp: number; fn: number };
  precision: number;
  recall: number;
  f1: number;
}

function ratio(numerator: number, denominator: number): number {
  // No positives to find/predict → perfect by convention (nothing to get wrong).
  return denominator === 0 ? 1 : numerator / denominator;
}

/**
 * Run the deterministic rules over every golden case and score finding codes as
 * a multi-label classification: precision = correct / predicted, recall =
 * correct / expected, aggregated across all cases (micro-average).
 */
export function evaluate(cases: GoldenCase[], now: Date): EvalReport {
  const results: CaseResult[] = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;

  for (const c of cases) {
    const predicted = runDeterministicRules({
      application: c.application,
      now,
      duplicates: c.duplicates,
    }).map((f) => f.code);

    const expectedSet = new Set(c.expected);
    const predictedSet = new Set(predicted);

    const caseTp = [...predictedSet].filter((code) =>
      expectedSet.has(code),
    ).length;
    const caseFp = [...predictedSet].filter(
      (code) => !expectedSet.has(code),
    ).length;
    const caseFn = [...expectedSet].filter(
      (code) => !predictedSet.has(code),
    ).length;

    tp += caseTp;
    fp += caseFp;
    fn += caseFn;

    results.push({
      name: c.name,
      expected: [...expectedSet],
      predicted: [...predictedSet],
      truePositives: caseTp,
      falsePositives: caseFp,
      falseNegatives: caseFn,
    });
  }

  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const f1 = ratio(2 * precision * recall, precision + recall);

  return { cases: results, totals: { tp, fp, fn }, precision, recall, f1 };
}

/** Render a short human-readable report (used by the eval runner + CI logs). */
export function formatReport(report: EvalReport): string {
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const failures = report.cases.filter(
    (c) => c.falsePositives > 0 || c.falseNegatives > 0,
  );
  const lines = [
    `Compliance eval — ${report.cases.length} cases`,
    `  precision ${pct(report.precision)}  recall ${pct(report.recall)}  f1 ${pct(report.f1)}`,
    `  tp=${report.totals.tp} fp=${report.totals.fp} fn=${report.totals.fn}`,
  ];
  if (failures.length > 0) {
    lines.push(`  ${failures.length} case(s) with errors:`);
    for (const c of failures) {
      lines.push(
        `    - ${c.name}: expected [${c.expected.join(', ')}] got [${c.predicted.join(', ')}]`,
      );
    }
  }
  return lines.join('\n');
}
