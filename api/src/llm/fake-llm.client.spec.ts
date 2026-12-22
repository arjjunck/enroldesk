import { z } from 'zod';
import { FakeLlmClient } from './fake-llm.client';
import {
  LlmUnavailableError,
  type StructuredCompletionRequest,
} from './llm-client.interface';

const schema = z.object({
  verdict: z.enum(['pass', 'flag']),
  note: z.string(),
});

function request(
  overrides: Partial<StructuredCompletionRequest<z.infer<typeof schema>>> = {},
): StructuredCompletionRequest<z.infer<typeof schema>> {
  return {
    system: 'system prompt',
    messages: [{ role: 'user', content: 'review this' }],
    schema,
    schemaName: 'verdict',
    promptVersion: 'test-v1',
    ...overrides,
  };
}

describe('FakeLlmClient', () => {
  it('is unavailable and throws until a response is scripted', async () => {
    const client = new FakeLlmClient();
    expect(client.available).toBe(false);
    await expect(client.completeStructured(request())).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
  });

  it('returns a scripted, schema-validated response', async () => {
    const client = new FakeLlmClient();
    client.respondWith({ verdict: 'flag', note: 'under 18' });

    expect(client.available).toBe(true);
    const result = await client.completeStructured(request());

    expect(result.data).toEqual({ verdict: 'flag', note: 'under 18' });
    expect(result.promptVersion).toBe('test-v1');
    expect(result.usage.costUsd).toBe(0);
  });

  it('records each call for assertions', async () => {
    const client = new FakeLlmClient();
    client.respondWith({ verdict: 'pass', note: 'ok' });

    await client.completeStructured(request({ promptVersion: 'v9' }));

    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]?.promptVersion).toBe('v9');
  });

  it('rejects a scripted response that violates the schema', async () => {
    const client = new FakeLlmClient();
    client.respondWith({ verdict: 'maybe', note: 'bad' });

    await expect(client.completeStructured(request())).rejects.toThrow(
      /failed schema "verdict"/,
    );
  });

  it('throws a scripted error', async () => {
    const client = new FakeLlmClient();
    client.failWith(new Error('rate limited'));

    await expect(client.completeStructured(request())).rejects.toThrow(
      'rate limited',
    );
  });

  it('serves responses in FIFO order and errors when the queue drains', async () => {
    const client = new FakeLlmClient();
    client.respondWith({ verdict: 'pass', note: 'first' });
    client.respondWith({ verdict: 'flag', note: 'second' });

    expect((await client.completeStructured(request())).data.note).toBe(
      'first',
    );
    expect((await client.completeStructured(request())).data.note).toBe(
      'second',
    );
    await expect(client.completeStructured(request())).rejects.toThrow(
      /no scripted response left/,
    );
  });

  it('reset() clears state and returns to unavailable', async () => {
    const client = new FakeLlmClient();
    client.respondWith({ verdict: 'pass', note: 'ok' });
    client.reset();

    expect(client.available).toBe(false);
    expect(client.calls).toHaveLength(0);
    await expect(client.completeStructured(request())).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
  });
});
