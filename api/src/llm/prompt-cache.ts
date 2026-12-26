import type Anthropic from '@anthropic-ai/sdk';

/**
 * Prompt caching for the stable system prompt.
 *
 * Every compliance review sends the same large system prompt, and the cascade,
 * specialists and failover multiply that across calls. Marking it with
 * `cache_control: ephemeral` lets Anthropic cache the prefix: the first call
 * writes the cache, and subsequent calls within the TTL read it at ~0.1x the
 * input-token cost instead of re-paying for the whole prompt each time.
 *
 * The system prompt is a perfect cache target — identical and by far the largest
 * stable part of the request, sent ahead of the small, per-application user turn.
 */

/**
 * Build the `system` field for a Messages request. When caching is on, the
 * prompt becomes a single cache-controlled text block; otherwise a plain string
 * (identical wire behaviour, no caching).
 */
export function cachedSystem(
  system: string,
  enabled: boolean,
): string | Anthropic.TextBlockParam[] {
  if (!enabled) {
    return system;
  }
  return [
    {
      type: 'text',
      text: system,
      cache_control: { type: 'ephemeral' },
    },
  ];
}
