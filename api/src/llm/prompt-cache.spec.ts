import { cachedSystem } from './prompt-cache';

describe('cachedSystem', () => {
  it('returns a cache-controlled text block when enabled', () => {
    const result = cachedSystem('You are a compliance assistant.', true);

    expect(result).toEqual([
      {
        type: 'text',
        text: 'You are a compliance assistant.',
        cache_control: { type: 'ephemeral' },
      },
    ]);
  });

  it('returns the plain string when caching is disabled', () => {
    const result = cachedSystem('You are a compliance assistant.', false);

    expect(result).toBe('You are a compliance assistant.');
  });
});
