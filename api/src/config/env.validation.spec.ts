import { validateEnv } from './env.validation';

const base = { DATABASE_URL: 'postgres://user:pass@localhost:5435/enroldesk' };

describe('validateEnv', () => {
  it('accepts a valid config and applies defaults', () => {
    const env = validateEnv(base);

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(4000);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('coerces PORT from a string', () => {
    const env = validateEnv({ ...base, PORT: '8080' });

    expect(env.PORT).toBe(8080);
  });

  it('throws when DATABASE_URL is missing', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('throws when DATABASE_URL is not a postgres URL', () => {
    expect(() => validateEnv({ DATABASE_URL: 'http://example.com' })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it('throws when PORT is not a positive integer', () => {
    expect(() => validateEnv({ ...base, PORT: '-1' })).toThrow();
    expect(() => validateEnv({ ...base, PORT: 'abc' })).toThrow();
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'staging' })).toThrow();
  });

  it('accepts the postgresql:// protocol too', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'postgresql://u:p@localhost:5435/db' }),
    ).not.toThrow();
  });

  it('leaves ANTHROPIC_API_KEY unset and defaults the model', () => {
    const env = validateEnv(base);

    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_MODEL).toBe('claude-opus-5-5');
  });

  it('keeps a provided ANTHROPIC_API_KEY and model', () => {
    const env = validateEnv({
      ...base,
      ANTHROPIC_API_KEY: 'sk-ant-test',
      ANTHROPIC_MODEL: 'claude-sonnet-5-5',
    });

    expect(env.ANTHROPIC_API_KEY).toBe('sk-ant-test');
    expect(env.ANTHROPIC_MODEL).toBe('claude-sonnet-5-5');
  });
});
