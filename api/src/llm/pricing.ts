/**
 * Per-model USD pricing (per 1M tokens) for rough cost logging.
 * Source: Anthropic pricing as of 2026-11. Cache reads are billed ~0.1x input.
 * These are estimates for observability, not billing — keep them approximate.
 */
export interface ModelPrice {
  inputPerMTok: number;
  outputPerMTok: number;
}

const PRICES: Record<string, ModelPrice> = {
  'claude-opus-5-5': { inputPerMTok: 4, outputPerMTok: 20 },
  'claude-opus-5': { inputPerMTok: 5, outputPerMTok: 25 },
  'claude-sonnet-5-5': { inputPerMTok: 2, outputPerMTok: 10 },
  'claude-haiku-5-5': { inputPerMTok: 0.1, outputPerMTok: 0.5 },
};

const CACHE_READ_MULTIPLIER = 0.1;
const FALLBACK = PRICES['claude-opus-5-5'];

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens = 0,
): number {
  const price = PRICES[model] ?? FALLBACK;
  const input = (inputTokens / 1_000_000) * price.inputPerMTok;
  const cached =
    (cacheReadTokens / 1_000_000) * price.inputPerMTok * CACHE_READ_MULTIPLIER;
  const output = (outputTokens / 1_000_000) * price.outputPerMTok;
  return input + cached + output;
}
