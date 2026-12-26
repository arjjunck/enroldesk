import {
  CircuitBreaker,
  CircuitBreakerOptions,
  CircuitOpenError,
  TimeoutError,
} from './circuit-breaker';

const opts = (
  over: Partial<CircuitBreakerOptions> = {},
): CircuitBreakerOptions => ({
  timeoutMs: 50,
  maxRetries: 0,
  backoffMs: 1,
  failureThreshold: 2,
  cooldownMs: 40,
  ...over,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('CircuitBreaker', () => {
  it('returns the result when the call succeeds', async () => {
    const cb = new CircuitBreaker('ok', opts());
    await expect(cb.execute(() => Promise.resolve(42))).resolves.toBe(42);
    expect(cb.currentState).toBe('closed');
  });

  it('times out a call that exceeds the deadline', async () => {
    const cb = new CircuitBreaker('slow', opts({ timeoutMs: 20 }));
    // A promise that never settles — no timer, so no open handle.
    await expect(
      cb.execute(() => new Promise(() => {})),
    ).rejects.toBeInstanceOf(TimeoutError);
  });

  it('retries and then succeeds within maxRetries', async () => {
    const cb = new CircuitBreaker('retry', opts({ maxRetries: 2 }));
    let calls = 0;
    const result = await cb.execute(() => {
      calls++;
      return calls < 3
        ? Promise.reject(new Error('transient'))
        : Promise.resolve('ok');
    });
    expect(result).toBe('ok');
    expect(calls).toBe(3); // 1 + 2 retries
    expect(cb.currentState).toBe('closed');
  });

  it('opens after the failure threshold and then fast-fails', async () => {
    const cb = new CircuitBreaker('fail', opts({ failureThreshold: 2 }));
    const boom = () => Promise.reject(new Error('down'));

    await expect(cb.execute(boom)).rejects.toThrow('down');
    await expect(cb.execute(boom)).rejects.toThrow('down');
    expect(cb.currentState).toBe('open');

    // While open, the call is rejected without invoking fn.
    let invoked = false;
    await expect(
      cb.execute(() => {
        invoked = true;
        return Promise.resolve('x');
      }),
    ).rejects.toBeInstanceOf(CircuitOpenError);
    expect(invoked).toBe(false);
  });

  it('half-opens after cooldown and closes on a successful trial', async () => {
    const cb = new CircuitBreaker(
      'recover',
      opts({ failureThreshold: 1, cooldownMs: 20 }),
    );
    await expect(
      cb.execute(() => Promise.reject(new Error('down'))),
    ).rejects.toThrow();
    expect(cb.currentState).toBe('open');

    await sleep(30); // let the cooldown elapse

    await expect(cb.execute(() => Promise.resolve('back'))).resolves.toBe(
      'back',
    );
    expect(cb.currentState).toBe('closed');
  });

  it('re-opens if the half-open trial fails', async () => {
    const cb = new CircuitBreaker(
      'reopen',
      opts({ failureThreshold: 1, cooldownMs: 20 }),
    );
    await expect(
      cb.execute(() => Promise.reject(new Error('down'))),
    ).rejects.toThrow();
    await sleep(30);
    await expect(
      cb.execute(() => Promise.reject(new Error('still down'))),
    ).rejects.toThrow('still down');
    expect(cb.currentState).toBe('open');
  });
});
