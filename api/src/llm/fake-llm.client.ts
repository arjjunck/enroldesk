import {
  type ChatRequest,
  type ChatStreamEvent,
  type LlmClient,
  LlmUnavailableError,
  type StructuredCompletionRequest,
  type StructuredCompletionResult,
} from './llm-client.interface';

type QueueItem =
  { kind: 'data'; data: unknown } | { kind: 'error'; error: Error };

/**
 * Deterministic LlmClient for tests and for running the app with no API key.
 *
 * Two modes:
 *  - Default (no responses queued): `available` is false and any call throws
 *    LlmUnavailableError. Agents check `available` and fall back to deterministic
 *    behaviour, so the app runs fine with ANTHROPIC_API_KEY unset.
 *  - Tests call `respondWith(...)` / `failWith(...)` to script responses. Each
 *    queued value is validated against the caller's schema, mirroring the real
 *    client's guarantee.
 */
export class FakeLlmClient implements LlmClient {
  private readonly queue: QueueItem[] = [];
  private readonly chatQueue: ChatStreamEvent[][] = [];
  private _available = false;

  /** Captured structured-completion requests, in order, for test assertions. */
  readonly calls: StructuredCompletionRequest<unknown>[] = [];
  /** Captured chat requests, in order, for test assertions. */
  readonly chatCalls: ChatRequest[] = [];

  get available(): boolean {
    return this._available;
  }

  /** Queue a successful response (validated against the schema at call time). */
  respondWith(data: unknown): this {
    this.queue.push({ kind: 'data', data });
    this._available = true;
    return this;
  }

  /** Queue an error to be thrown on the next call. */
  failWith(error: Error): this {
    this.queue.push({ kind: 'error', error });
    this._available = true;
    return this;
  }

  /** Queue the events for the next chat turn (marks the client available). */
  scriptChat(events: ChatStreamEvent[]): this {
    this.chatQueue.push(events);
    this._available = true;
    return this;
  }

  reset(): void {
    this.queue.length = 0;
    this.chatQueue.length = 0;
    this.calls.length = 0;
    this.chatCalls.length = 0;
    this._available = false;
  }

  async *chatStream(request: ChatRequest): AsyncGenerator<ChatStreamEvent> {
    this.chatCalls.push(request);

    const scripted = this.chatQueue.shift();
    if (scripted) {
      yield* scripted;
      return;
    }

    if (!this._available) {
      yield {
        type: 'text',
        delta:
          'The staff assistant needs ANTHROPIC_API_KEY to run. Deterministic features still work without it.',
      };
      yield { type: 'done', usage: null };
      return;
    }

    yield { type: 'done', usage: null };
  }

  completeStructured<T>(
    request: StructuredCompletionRequest<T>,
  ): Promise<StructuredCompletionResult<T>> {
    this.calls.push(request as StructuredCompletionRequest<unknown>);

    if (!this._available) {
      return Promise.reject(new LlmUnavailableError());
    }

    const next = this.queue.shift();
    if (!next) {
      return Promise.reject(
        new Error('FakeLlmClient: no scripted response left in the queue'),
      );
    }
    if (next.kind === 'error') {
      return Promise.reject(next.error);
    }

    const parsed = request.schema.safeParse(next.data);
    if (!parsed.success) {
      return Promise.reject(
        new Error(
          `FakeLlmClient: scripted response failed schema "${request.schemaName}": ${parsed.error.message}`,
        ),
      );
    }

    return Promise.resolve({
      data: parsed.data,
      usage: {
        model: 'fake',
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        costUsd: 0,
      },
      promptVersion: request.promptVersion,
    });
  }
}
