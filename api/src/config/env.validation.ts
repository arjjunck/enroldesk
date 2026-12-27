import { z } from 'zod';

/**
 * Schema for the environment this app needs. Validated once at startup
 * (ConfigModule `validate`) so a missing or malformed variable fails the boot
 * immediately with a clear message, instead of surfacing as a confusing runtime
 * error later (e.g. a connection failure deep in a request).
 */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // Comma-separated list of allowed browser origins (CORS). Optional.
    CORS_ORIGINS: z.string().optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    // --- Phase 3: LLM / agentic features ---
    // Optional: when unset, LLM features degrade to deterministic behaviour.
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    // Fallback model used when a call site does not request a specific tier.
    ANTHROPIC_MODEL: z.string().min(1).default('claude-opus-5-5'),
    // --- Phase 5+: multi-model orchestration ---
    // Concrete model behind each capability tier (see model-tier.ts).
    LLM_MODEL_FAST: z.string().min(1).default('claude-haiku-5-5'),
    LLM_MODEL_BALANCED: z.string().min(1).default('claude-sonnet-5-5'),
    LLM_MODEL_DEEP: z.string().min(1).default('claude-opus-5-5'),
    // Model failover: when a tier's model is failing, fall back to a cheaper
    // tier (deep → balanced → fast) via a per-model circuit breaker.
    LLM_FAILOVER: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    // Prompt caching: mark the stable system prompt for Anthropic prompt caching
    // so repeated calls read the cached prefix at ~0.1x input cost.
    LLM_PROMPT_CACHE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    // Compliance review cascade: triage on the fast tier, escalate to deep only
    // when warranted. Set to "false" to always run the deep model directly.
    COMPLIANCE_CASCADE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    // Multi-agent decomposition: fan out to parallel specialist reviewers
    // instead of one generalist review. Takes precedence over the cascade.
    COMPLIANCE_MULTI_AGENT: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    // LLM-as-judge guardrail: a second model reviews the agent's findings and
    // drops off-policy ones. Deterministic PII redaction runs regardless.
    COMPLIANCE_JUDGE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    // --- Phase 4.3: authentication ---
    // How the tenant (and, in oidc mode, the user + roles) is resolved per request:
    //   header -> trust the X-Provider-Id header (local dev / tests only)
    //   oidc   -> require a verified Bearer JWT
    AUTH_MODE: z.enum(['header', 'oidc']).default('header'),
    // OIDC verification (production). Issuer + audience are checked on every token.
    OIDC_ISSUER: z.string().min(1).optional(),
    OIDC_AUDIENCE: z.string().min(1).optional(),
    // Remote JWKS endpoint for RS256 (e.g. Keycloak's .../certs).
    OIDC_JWKS_URL: z.url().optional(),
    // Dev/test shortcut: verify HS256 tokens with this shared secret instead of a
    // real IdP. Never set this in production.
    AUTH_DEV_SECRET: z.string().min(16).optional(),
    // --- Phase 5.1: events / background jobs ---
    // Redis connection for BullMQ. Optional: when unset, the outbox still
    // records events but the relay/worker don't start (async processing is off).
    REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
  })
  .refine(
    (env) =>
      env.AUTH_MODE !== 'oidc' ||
      Boolean(env.OIDC_JWKS_URL || env.AUTH_DEV_SECRET),
    {
      error:
        'AUTH_MODE=oidc requires OIDC_JWKS_URL (production) or AUTH_DEV_SECRET (dev/test)',
      path: ['AUTH_MODE'],
    },
  );

export type Env = z.infer<typeof envSchema>;

/**
 * ConfigModule.validate hook. Returns the parsed (and defaulted/coerced) config
 * on success; throws with every problem listed on failure.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map(
        (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
      )
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
