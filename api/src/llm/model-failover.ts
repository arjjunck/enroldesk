/**
 * Model failover with a per-model circuit breaker.
 *
 * When a model is failing (rate limits, 5xx, timeouts), keep hammering it and
 * every request pays the full retry cost before giving up. A circuit breaker
 * trips after a few consecutive failures and "opens" — further calls skip that
 * model immediately until a cooldown passes — and failover moves on to the next
 * model in a chain (e.g. deep → balanced → fast). For advisory findings, a
 * cheaper model's answer beats no answer.
 *
 * This module owns only the cross-model orchestration; retrying a *single* model
 * on a transient blip stays with the caller (the LLM client), so one 429 doesn't
 * immediately burn down to a cheaper tier.
 */

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface BreakerOptions {
  /** Consecutive failures before the circuit opens. */
  failureThreshold: number;
  /** How long the circuit stays open before a trial call is allowed. */
  cooldownMs: number;
}

export const DEFAULT_BREAKER_OPTIONS: BreakerOptions = {
  failureThreshold: 3,
  cooldownMs: 30_000,
};

class ModelBreaker {
  private failures = 0;
  private openedAt = 0;
  private state: CircuitState = 'closed';

  constructor(
    private readonly opts: BreakerOptions,
    private readonly now: () => number,
  ) {}

  get currentState(): CircuitState {
    return this.state;
  }

  /** May a call be attempted now? Transitions open → half-open after cooldown. */
  canTry(): boolean {
    if (this.state !== 'open') {
      return true;
    }
    if (this.now() - this.openedAt >= this.opts.cooldownMs) {
      this.state = 'half-open';
      return true;
    }
    return false;
  }

  onSuccess(): void {
    this.failures = 0;
    this.state = 'closed';
  }

  onFailure(): void {
    // A failed trial in half-open re-opens immediately; otherwise count toward
    // the threshold.
    if (this.state === 'half-open') {
      this.trip();
      return;
    }
    this.failures += 1;
    if (this.failures >= this.opts.failureThreshold) {
      this.trip();
    }
  }

  private trip(): void {
    this.state = 'open';
    this.openedAt = this.now();
    this.failures = 0;
  }
}

export interface FailoverResult<T> {
  result: T;
  /** The model that produced the result. */
  model: string;
  /** Trace of what was attempted, e.g. ["opus:fail", "sonnet"]. */
  trace: string[];
}

/** Raised when every model in the chain is unavailable or exhausted. */
export class AllModelsUnavailableError extends Error {
  constructor(public readonly trace: string[]) {
    super(`All models unavailable: ${trace.join(', ')}`);
    this.name = 'AllModelsUnavailableError';
  }
}

export class ModelFailover {
  private readonly breakers = new Map<string, ModelBreaker>();

  constructor(
    private readonly opts: BreakerOptions = DEFAULT_BREAKER_OPTIONS,
    private readonly now: () => number = Date.now,
  ) {}

  private breaker(model: string): ModelBreaker {
    let b = this.breakers.get(model);
    if (!b) {
      b = new ModelBreaker(this.opts, this.now);
      this.breakers.set(model, b);
    }
    return b;
  }

  stateOf(model: string): CircuitState {
    return this.breaker(model).currentState;
  }

  /**
   * Try each model in order. `attempt` runs one model (with the caller's own
   * per-model retry). `shouldFailover(err)` decides whether a failure is worth
   * moving to the next model — a non-failover error (e.g. a content refusal or a
   * 400) throws straight out instead of silently degrading to another model.
   */
  async run<T>(
    models: string[],
    attempt: (model: string) => Promise<T>,
    shouldFailover: (error: unknown) => boolean,
  ): Promise<FailoverResult<T>> {
    const trace: string[] = [];
    let lastError: unknown;

    for (const model of models) {
      const breaker = this.breaker(model);
      if (!breaker.canTry()) {
        trace.push(`${model}:open`);
        continue;
      }
      try {
        const result = await attempt(model);
        breaker.onSuccess();
        trace.push(model);
        return { result, model, trace };
      } catch (error) {
        breaker.onFailure();
        lastError = error;
        trace.push(`${model}:fail`);
        if (!shouldFailover(error)) {
          throw error;
        }
      }
    }

    if (lastError !== undefined) {
      throw lastError;
    }
    throw new AllModelsUnavailableError(trace);
  }
}
