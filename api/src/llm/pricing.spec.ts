import { estimateCostUsd } from './pricing';

describe('estimateCostUsd', () => {
  it('prices input and output tokens for a known model', () => {
    // opus-5-5: $4 / 1M input, $20 / 1M output.
    const cost = estimateCostUsd('claude-opus-5-5', 1_000_000, 1_000_000);
    expect(cost).toBeCloseTo(24, 6);
  });

  it('prices cache reads at ~0.1x input', () => {
    const cost = estimateCostUsd('claude-opus-5-5', 0, 0, 1_000_000);
    expect(cost).toBeCloseTo(0.4, 6);
  });

  it('falls back to the default model price for an unknown model', () => {
    const known = estimateCostUsd('claude-opus-5-5', 500_000, 100_000);
    const unknown = estimateCostUsd('some-future-model', 500_000, 100_000);
    expect(unknown).toBeCloseTo(known, 6);
  });

  it('is zero for zero tokens', () => {
    expect(estimateCostUsd('claude-opus-5-5', 0, 0)).toBe(0);
  });
});
