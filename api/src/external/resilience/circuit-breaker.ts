import { Logger } from '@nestjs/common';

/** A call exceeded its deadline. */
export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Call timed out after ${ms}ms`);
    this.name = 'TimeoutError';
  }
}

/** The breaker is open, so the call was rejected without being attempted. */
export class CircuitOpenError extends Error {
  constructor(name: string) {
    super(`Circuit "${name}" is open`);
    this.name = 'CircuitOpenError';
  }
}

export interface CircuitBreakerOptions {
  /** Per-attempt deadline. */
  timeoutMs: number;
  /** Extra attempts after the first (so 2 ⇒ up to 3 tries). */
  maxRetries: number;
  /** Base backoff; attempt n waits backoffMs * 2^(n-1). */
  backoffMs: number;
  /** Consecutive failed executes that trip the breaker open. */
  failureThreshold: number;
  /** How long the breaker stays open before a half-open trial. */
  cooldownMs: number;
}

type State = 'closed' | 'open' | 'half-open';

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Reject if `promise` doesn't settle within `ms` (timer cleared either way). */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Resilience around a single flaky dependency: per-attempt **timeout**, bounded
 * **retry** with exponential backoff, and a **circuit breaker** so a dependency
 * that is down fails fast (and stops being hammered) instead of making every
 * request wait out the full timeout × retries.
 *
 * States: closed (normal) → open (fast-fail for cooldownMs after
 * failureThreshold consecutive failures) → half-open (one trial; success
 * closes, failure re-opens). One instance per dependency; it's a singleton so
 * the state persists across requests — that's the point.
 */
export class CircuitBreaker {
  private readonly logger: Logger;
  private state: State = 'closed';
  private consecutiveFailures = 0;
  private openedAt = 0;

  constructor(
    private readonly name: string,
    private readonly options: CircuitBreakerOptions,
  ) {
    this.logger = new Logger(`CircuitBreaker:${name}`);
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() - this.openedAt < this.options.cooldownMs) {
        throw new CircuitOpenError(this.name);
      }
      // Cooldown elapsed: allow a single trial call.
      this.state = 'half-open';
      this.logger.log('Cooldown elapsed — half-open trial');
    }

    try {
      const result = await this.attemptWithRetries(fn);
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure();
      throw err;
    }
  }

  private async attemptWithRetries<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.options.maxRetries; attempt++) {
      try {
        return await withTimeout(fn(), this.options.timeoutMs);
      } catch (err) {
        lastError = err;
        if (attempt < this.options.maxRetries) {
          await sleep(this.options.backoffMs * 2 ** attempt);
        }
      }
    }
    throw lastError;
  }

  private onSuccess(): void {
    this.consecutiveFailures = 0;
    if (this.state !== 'closed') {
      this.logger.log('Trial succeeded — circuit closed');
    }
    this.state = 'closed';
  }

  private onFailure(): void {
    this.consecutiveFailures++;
    if (
      this.state === 'half-open' ||
      this.consecutiveFailures >= this.options.failureThreshold
    ) {
      this.state = 'open';
      this.openedAt = Date.now();
      this.logger.warn(
        `Circuit opened after ${this.consecutiveFailures} consecutive failure(s)`,
      );
    }
  }

  /** Current state — for tests and health reporting. */
  get currentState(): State {
    return this.state;
  }
}
