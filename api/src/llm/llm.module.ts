import Anthropic from '@anthropic-ai/sdk';
import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnthropicLlmBatchClient } from './anthropic-llm-batch.client';
import { AnthropicLlmClient } from './anthropic-llm.client';
import { FakeLlmBatchClient } from './fake-llm-batch.client';
import { FakeLlmClient } from './fake-llm.client';
import { LLM_BATCH_CLIENT, type LlmBatchClient } from './llm-batch.interface';
import { LLM_CLIENT, type LlmClient } from './llm-client.interface';
import { ModelFailover } from './model-failover';
import { DEFAULT_TIER_MODELS, type TierModels } from './model-tier';

const LLM_REQUEST_TIMEOUT_MS = 60_000;

/**
 * Wires the LlmClient seam. When ANTHROPIC_API_KEY is set we use the real
 * Anthropic client; otherwise we fall back to the FakeLlmClient so the app
 * (and CI) runs with no key — LLM-backed features degrade to deterministic
 * behaviour instead of crashing. Global so any feature module can inject it.
 */
@Global()
@Module({
  providers: [
    {
      provide: LLM_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): LlmClient => {
        const logger = new Logger('LlmModule');
        const apiKey = config.get<string>('ANTHROPIC_API_KEY');
        const model =
          config.get<string>('ANTHROPIC_MODEL') ?? 'claude-opus-5-5';
        const tierModels: TierModels = {
          fast:
            config.get<string>('LLM_MODEL_FAST') ?? DEFAULT_TIER_MODELS.fast,
          balanced:
            config.get<string>('LLM_MODEL_BALANCED') ??
            DEFAULT_TIER_MODELS.balanced,
          deep:
            config.get<string>('LLM_MODEL_DEEP') ?? DEFAULT_TIER_MODELS.deep,
        };

        if (!apiKey) {
          logger.warn(
            'ANTHROPIC_API_KEY not set — using FakeLlmClient. LLM features are disabled.',
          );
          return new FakeLlmClient();
        }

        logger.log(
          `LLM enabled (default: ${model}; tiers: fast=${tierModels.fast}, balanced=${tierModels.balanced}, deep=${tierModels.deep})`,
        );
        const anthropic = new Anthropic({
          apiKey,
          timeout: LLM_REQUEST_TIMEOUT_MS,
          maxRetries: 0, // our client owns retries/backoff
        });
        const failoverEnabled = config.get<boolean>('LLM_FAILOVER') ?? true;
        const promptCacheEnabled =
          config.get<boolean>('LLM_PROMPT_CACHE') ?? true;
        return new AnthropicLlmClient(
          anthropic,
          model,
          tierModels,
          2,
          new ModelFailover(),
          failoverEnabled,
          promptCacheEnabled,
        );
      },
    },
    {
      // The Message Batches seam — ~50% cheaper, async, for bulk work. Shares
      // the key/model config with LLM_CLIENT; falls back to a no-op fake with
      // no key so bulk endpoints refuse cleanly rather than crash.
      provide: LLM_BATCH_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): LlmBatchClient => {
        const apiKey = config.get<string>('ANTHROPIC_API_KEY');
        if (!apiKey) {
          return new FakeLlmBatchClient();
        }
        const model =
          config.get<string>('ANTHROPIC_MODEL') ?? 'claude-opus-5-5';
        const tierModels: TierModels = {
          fast:
            config.get<string>('LLM_MODEL_FAST') ?? DEFAULT_TIER_MODELS.fast,
          balanced:
            config.get<string>('LLM_MODEL_BALANCED') ??
            DEFAULT_TIER_MODELS.balanced,
          deep:
            config.get<string>('LLM_MODEL_DEEP') ?? DEFAULT_TIER_MODELS.deep,
        };
        const promptCacheEnabled =
          config.get<boolean>('LLM_PROMPT_CACHE') ?? true;
        const anthropic = new Anthropic({
          apiKey,
          timeout: LLM_REQUEST_TIMEOUT_MS,
          maxRetries: 2,
        });
        return new AnthropicLlmBatchClient(
          anthropic,
          tierModels,
          model,
          promptCacheEnabled,
        );
      },
    },
  ],
  exports: [LLM_CLIENT, LLM_BATCH_CLIENT],
})
export class LlmModule {}
