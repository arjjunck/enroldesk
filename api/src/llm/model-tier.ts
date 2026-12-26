/**
 * Model tiers for multi-model orchestration.
 *
 * A "tier" is a capability/cost band, not a concrete model id. Call sites ask
 * for the *kind* of model they need (cheap triage vs deep reasoning); the
 * concrete Claude model behind each tier is config-driven, so we can retune the
 * mapping without touching business code.
 *
 *   fast     — cheapest/fastest, for triage and interactive chat (Haiku).
 *   balanced — mid cost/quality, good default for assistants (Sonnet).
 *   deep     — most capable, for high-stakes reasoning (Opus).
 */
export type ModelTier = 'fast' | 'balanced' | 'deep';

export interface TierModels {
  fast: string;
  balanced: string;
  deep: string;
}

/** Defaults mirror env.validation; kept here so the type has a usable literal. */
export const DEFAULT_TIER_MODELS: TierModels = {
  fast: 'claude-haiku-5-5',
  balanced: 'claude-sonnet-5-5',
  deep: 'claude-opus-5-5',
};
