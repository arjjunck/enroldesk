import { z } from 'zod';

/**
 * Schema for the environment this app needs. Validated once at startup
 * (ConfigModule `validate`) so a missing or malformed variable fails the boot
 * immediately with a clear message, instead of surfacing as a confusing runtime
 * error later (e.g. a connection failure deep in a request).
 */
export const envSchema = z.object({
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
  // Compliance review cascade: triage on the fast tier, escalate to deep only
  // when warranted. Set to "false" to always run the deep model directly.
  COMPLIANCE_CASCADE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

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
