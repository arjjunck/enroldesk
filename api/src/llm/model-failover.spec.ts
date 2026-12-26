import { AllModelsUnavailableError, ModelFailover } from './model-failover';

const alwaysFailover = () => true;

describe('ModelFailover', () => {
  it('returns the first model that succeeds without trying the rest', async () => {
    const failover = new ModelFailover();
    const attempt = jest.fn(async (model: string) => `ok:${model}`);

    const res = await failover.run(['a', 'b'], attempt, alwaysFailover);

    expect(res).toEqual({ result: 'ok:a', model: 'a', trace: ['a'] });
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('fails over to the next model on a failover-eligible error', async () => {
    const failover = new ModelFailover();
    const attempt = jest.fn(async (model: string) => {
      if (model === 'a') {
        throw new Error('a is down');
      }
      return `ok:${model}`;
    });

    const res = await failover.run(['a', 'b'], attempt, alwaysFailover);

    expect(res.model).toBe('b');
    expect(res.trace).toEqual(['a:fail', 'b']);
  });

  it('does not fail over on a non-failover error — it rethrows immediately', async () => {
    const failover = new ModelFailover();
    const attempt = jest.fn(async () => {
      throw new Error('refusal');
    });

    await expect(
      failover.run(['a', 'b'], attempt, () => false),
    ).rejects.toThrow('refusal');
    // 'b' was never tried.
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  describe('circuit breaker', () => {
    let now: number;
    const clock = () => now;

    beforeEach(() => {
      now = 0;
    });

    it('opens after the failure threshold and then skips the model', async () => {
      const failover = new ModelFailover(
        { failureThreshold: 2, cooldownMs: 1000 },
        clock,
      );
      const attempt = jest.fn(async () => {
        throw new Error('down');
      });

      // Two failures trip the breaker open.
      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toThrow('down');
      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toThrow('down');
      expect(failover.stateOf('a')).toBe('open');

      // Third call: breaker open → model skipped, attempt not invoked.
      attempt.mockClear();
      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toBeInstanceOf(AllModelsUnavailableError);
      expect(attempt).not.toHaveBeenCalled();
    });

    it('half-opens after cooldown and closes on a success', async () => {
      const failover = new ModelFailover(
        { failureThreshold: 1, cooldownMs: 1000 },
        clock,
      );
      let healthy = false;
      const attempt = jest.fn(async (model: string) => {
        if (!healthy) {
          throw new Error('down');
        }
        return `ok:${model}`;
      });

      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toThrow('down');
      expect(failover.stateOf('a')).toBe('open');

      // Before cooldown: still skipped.
      now = 500;
      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toBeInstanceOf(AllModelsUnavailableError);

      // After cooldown: a trial is allowed and succeeds → closed.
      now = 1000;
      healthy = true;
      const res = await failover.run(['a'], attempt, alwaysFailover);
      expect(res.result).toBe('ok:a');
      expect(failover.stateOf('a')).toBe('closed');
    });

    it('re-opens if the half-open trial fails again', async () => {
      const failover = new ModelFailover(
        { failureThreshold: 1, cooldownMs: 1000 },
        clock,
      );
      const attempt = jest.fn(async () => {
        throw new Error('still down');
      });

      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toThrow('still down');
      now = 1000; // cooldown elapsed → next call half-opens and fails
      await expect(
        failover.run(['a'], attempt, alwaysFailover),
      ).rejects.toThrow('still down');
      expect(failover.stateOf('a')).toBe('open');
    });
  });
});
