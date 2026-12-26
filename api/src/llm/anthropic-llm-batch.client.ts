import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Logger } from '@nestjs/common';
import type { z } from 'zod';
import type {
  BatchItemOutcome,
  BatchJobStatus,
  BatchRequestItem,
  LlmBatchClient,
} from './llm-batch.interface';
import type { ModelTier, TierModels } from './model-tier';
import { cachedSystem } from './prompt-cache';

const DEFAULT_MAX_TOKENS = 2000;

/**
 * Real batch client over `client.messages.batches`. Thin by design: it maps our
 * BatchRequestItem to the provider's request shape, and maps provider results
 * back to BatchItemOutcome. Structured-output JSON is returned as raw text; the
 * caller validates it against the same schema it submitted.
 */
export class AnthropicLlmBatchClient implements LlmBatchClient {
  readonly available = true;
  private readonly logger = new Logger(AnthropicLlmBatchClient.name);

  constructor(
    private readonly client: Anthropic,
    private readonly tierModels: TierModels,
    private readonly defaultModel: string,
    private readonly promptCacheEnabled = true,
  ) {}

  private resolveModel(tier?: ModelTier): string {
    return tier ? this.tierModels[tier] : this.defaultModel;
  }

  async submit(items: BatchRequestItem[]): Promise<string> {
    const batch = await this.client.messages.batches.create({
      requests: items.map((item) => ({
        custom_id: item.customId,
        params: {
          model: this.resolveModel(item.tier),
          max_tokens: item.maxTokens ?? DEFAULT_MAX_TOKENS,
          thinking: { type: 'adaptive' },
          output_config: {
            effort: item.effort ?? 'high',
            format: zodOutputFormat(item.schema as z.ZodType),
          },
          system: cachedSystem(item.system, this.promptCacheEnabled),
          messages: [{ role: 'user', content: item.userContent }],
        },
      })),
    });
    this.logger.log(`Submitted batch ${batch.id} (${items.length} requests)`);
    return batch.id;
  }

  async status(jobId: string): Promise<BatchJobStatus> {
    const batch = await this.client.messages.batches.retrieve(jobId);
    const c = batch.request_counts;
    return {
      id: batch.id,
      status: batch.processing_status,
      counts: {
        processing: c.processing,
        succeeded: c.succeeded,
        errored: c.errored,
        canceled: c.canceled,
        expired: c.expired,
      },
    };
  }

  async collect(jobId: string): Promise<BatchItemOutcome[]> {
    const stream = await this.client.messages.batches.results(jobId);
    const outcomes: BatchItemOutcome[] = [];
    for await (const entry of stream) {
      outcomes.push(toOutcome(entry));
    }
    return outcomes;
  }
}

/** Map one provider result to our terminal outcome shape. */
function toOutcome(
  entry: Anthropic.Messages.MessageBatchIndividualResponse,
): BatchItemOutcome {
  const { custom_id: customId, result } = entry;
  switch (result.type) {
    case 'succeeded':
      return {
        customId,
        status: 'succeeded',
        text: extractText(result.message),
      };
    case 'errored':
      return {
        customId,
        status: 'errored',
        text: null,
        error: result.error.error.type,
      };
    case 'canceled':
      return { customId, status: 'canceled', text: null, error: 'canceled' };
    case 'expired':
      return { customId, status: 'expired', text: null, error: 'expired' };
  }
}

/** Concatenate the text blocks of a message — the structured-output JSON. */
function extractText(message: Anthropic.Messages.Message): string | null {
  const text = message.content
    .filter(
      (block): block is Anthropic.Messages.TextBlock => block.type === 'text',
    )
    .map((block) => block.text)
    .join('');
  return text.length > 0 ? text : null;
}
