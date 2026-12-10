import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Logger } from '@nestjs/common';
import type { z } from 'zod';
import {
  type LlmClient,
  type LlmUsage,
  type StructuredCompletionRequest,
  type StructuredCompletionResult,
} from './llm-client.interface';
import { estimateCostUsd } from './pricing';

const DEFAULT_MAX_TOKENS = 8000;
const BACKOFF_BASE_MS = 500;

/**
 * Real LlmClient backed by the Anthropic Messages API.
 *
 * Responsibilities beyond a raw SDK call:
 *  - Zod-validated structured output (`messages.parse` + `zodOutputFormat`).
 *  - Retries with exponential backoff on transient errors (429 / 5xx / network).
 *  - Per-request timeout (set on the SDK client).
 *  - Token + cost logging tagged with schema name and prompt version.
 *
 * It never decides outcomes — callers own the business logic. This is just the
 * transport seam (think of it as the repository, not the service).
 */
export class AnthropicLlmClient implements LlmClient {
  readonly available = true;
  private readonly logger = new Logger(AnthropicLlmClient.name);

  constructor(
    private readonly client: Anthropic,
    private readonly model: string,
    private readonly maxRetries = 2,
  ) {}

  async completeStructured<T>(
    request: StructuredCompletionRequest<T>,
  ): Promise<StructuredCompletionResult<T>> {
    const startedAt = Date.now();
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await this.client.messages.parse({
          model: this.model,
          max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
          thinking: { type: 'adaptive' },
          output_config: {
            effort: request.effort ?? 'high',
            format: zodOutputFormat(request.schema as z.ZodType),
          },
          system: request.system,
          messages: request.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        });

        if (response.stop_reason === 'refusal') {
          // A refusal is terminal, not transient — do not retry.
          throw new Error(
            `LLM refused the request (category: ${
              response.stop_details?.category ?? 'unknown'
            })`,
          );
        }

        const parsed = response.parsed_output as T | null;
        if (parsed == null) {
          // Schema mismatch: retry (the model may produce valid output next time).
          throw new SchemaParseError('Model output did not satisfy the schema');
        }

        const usage = this.toUsage(response.usage);
        this.logger.log({
          msg: 'llm.completion',
          schemaName: request.schemaName,
          promptVersion: request.promptVersion,
          model: usage.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          cacheReadTokens: usage.cacheReadTokens,
          costUsd: Number(usage.costUsd.toFixed(6)),
          durationMs: Date.now() - startedAt,
          attempt,
        });

        return { data: parsed, usage, promptVersion: request.promptVersion };
      } catch (error) {
        lastError = error;
        if (!this.isRetryable(error) || attempt === this.maxRetries) {
          break;
        }
        await this.backoff(attempt);
      }
    }

    this.logger.error({
      msg: 'llm.completion.failed',
      schemaName: request.schemaName,
      promptVersion: request.promptVersion,
      durationMs: Date.now() - startedAt,
      error: lastError instanceof Error ? lastError.message : String(lastError),
    });
    throw lastError;
  }

  private toUsage(usage: Anthropic.Messages.Usage): LlmUsage {
    const inputTokens = usage.input_tokens ?? 0;
    const outputTokens = usage.output_tokens ?? 0;
    const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
    return {
      model: this.model,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      costUsd: estimateCostUsd(
        this.model,
        inputTokens,
        outputTokens,
        cacheReadTokens,
      ),
    };
  }

  private isRetryable(error: unknown): boolean {
    if (error instanceof SchemaParseError) {
      return true;
    }
    if (error instanceof Anthropic.APIError) {
      const status = error.status;
      return status === 408 || status === 429 || (status ?? 0) >= 500;
    }
    // Connection errors have no status and are worth a retry.
    return error instanceof Anthropic.APIConnectionError;
  }

  private backoff(attempt: number): Promise<void> {
    const jitter = Math.random() * BACKOFF_BASE_MS;
    const delay = BACKOFF_BASE_MS * 2 ** attempt + jitter;
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}

/** Raised when the model's output cannot be parsed against the schema. */
class SchemaParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchemaParseError';
  }
}
