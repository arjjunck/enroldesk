import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  type ChatRequest,
  type ChatStreamEvent,
  type ChatTool,
  type LlmClient,
  type LlmUsage,
  type StructuredCompletionRequest,
  type StructuredCompletionResult,
} from './llm-client.interface';
import { ModelFailover } from './model-failover';
import type { ModelTier, TierModels } from './model-tier';
import { estimateCostUsd } from './pricing';
import { cachedSystem } from './prompt-cache';

const DEFAULT_MAX_TOKENS = 8000;
const BACKOFF_BASE_MS = 500;
const CHAT_MAX_TOKENS = 4000;
const MAX_TOOL_ITERATIONS = 6;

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

  /** When failover is on, which tiers a tier may fall back to, cheapest-last. */
  private static readonly TIER_FALLBACKS: Record<ModelTier, ModelTier[]> = {
    deep: ['balanced', 'fast'],
    balanced: ['fast'],
    fast: [],
  };

  constructor(
    private readonly client: Anthropic,
    /** Model used when a request does not ask for a specific tier. */
    private readonly defaultModel: string,
    /** Concrete model behind each capability tier. */
    private readonly tierModels: TierModels,
    private readonly maxRetries = 2,
    /** Cross-model failover orchestrator (per-model circuit breakers). */
    private readonly failover: ModelFailover = new ModelFailover(),
    /** When true, a failing tier falls back to a cheaper one. */
    private readonly failoverEnabled = true,
    /** When true, mark the stable system prompt for prompt caching. */
    private readonly promptCacheEnabled = true,
  ) {}

  /** Resolve a request's tier to a concrete model, or the default. */
  private resolveModel(tier?: ModelTier): string {
    return tier ? this.tierModels[tier] : this.defaultModel;
  }

  /** The ordered model chain to try for a request: primary, then fallbacks. */
  private resolveChain(tier?: ModelTier): string[] {
    const primary = this.resolveModel(tier);
    if (!this.failoverEnabled || !tier) {
      return [primary];
    }
    const chain = [
      primary,
      ...AnthropicLlmClient.TIER_FALLBACKS[tier].map((t) => this.tierModels[t]),
    ];
    // Dedupe in case two tiers map to the same concrete model.
    return [...new Set(chain)];
  }

  async completeStructured<T>(
    request: StructuredCompletionRequest<T>,
  ): Promise<StructuredCompletionResult<T>> {
    const startedAt = Date.now();
    const chain = this.resolveChain(request.tier);

    try {
      const { result } = await this.failover.run(
        chain,
        (model) => this.attemptModel(model, request, startedAt),
        (error) => this.isRetryable(error),
      );
      return result;
    } catch (error) {
      this.logger.error({
        msg: 'llm.completion.failed',
        schemaName: request.schemaName,
        promptVersion: request.promptVersion,
        chain,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /** Run one model with per-model retry/backoff. Throws the last error if it fails. */
  private async attemptModel<T>(
    model: string,
    request: StructuredCompletionRequest<T>,
    startedAt: number,
  ): Promise<StructuredCompletionResult<T>> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await this.client.messages.parse({
          model,
          max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
          thinking: { type: 'adaptive' },
          output_config: {
            effort: request.effort ?? 'high',
            format: zodOutputFormat(request.schema as z.ZodType),
          },
          system: cachedSystem(request.system, this.promptCacheEnabled),
          messages: request.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        });

        if (response.stop_reason === 'refusal') {
          // A refusal is terminal, not transient — do not retry or fail over.
          throw new RefusalError(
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

        const usage = this.toUsage(response.usage, model);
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

    throw lastError;
  }

  /**
   * Streaming chat with a read-only tool loop. Yields text deltas as they
   * arrive, a `tool_use` event per tool the model invokes, and a final `done`
   * with aggregated usage. Capped at MAX_TOOL_ITERATIONS so a loop can't run
   * away. Tool inputs are validated against each tool's schema before running.
   */
  async *chatStream(request: ChatRequest): AsyncGenerator<ChatStreamEvent> {
    const toolsByName = new Map(request.tools.map((t) => [t.name, t]));
    const toolDefs = request.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: z.toJSONSchema(t.inputSchema) as Anthropic.Tool.InputSchema,
    }));

    const messages: Anthropic.MessageParam[] = request.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const model = this.resolveModel(request.tier);
    let usage: LlmUsage | null = null;

    try {
      for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
        const stream = this.client.messages.stream({
          model,
          max_tokens: request.maxTokens ?? CHAT_MAX_TOKENS,
          thinking: { type: 'adaptive' },
          output_config: { effort: request.effort ?? 'medium' },
          system: cachedSystem(request.system, this.promptCacheEnabled),
          tools: toolDefs,
          messages,
        });

        for await (const event of stream) {
          if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta'
          ) {
            yield { type: 'text', delta: event.delta.text };
          } else if (
            event.type === 'content_block_start' &&
            event.content_block.type === 'tool_use'
          ) {
            yield { type: 'tool_use', name: event.content_block.name };
          }
        }

        const message = await stream.finalMessage();
        usage = this.mergeUsage(usage, this.toUsage(message.usage, model));

        if (message.stop_reason === 'refusal') {
          yield {
            type: 'text',
            delta: '\n\n(I can’t help with that request.)',
          };
          break;
        }

        const toolUses = message.content.filter(
          (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
        );
        if (message.stop_reason !== 'tool_use' || toolUses.length === 0) {
          break;
        }

        messages.push({ role: 'assistant', content: message.content });
        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const use of toolUses) {
          results.push(await this.runTool(toolsByName, use));
        }
        messages.push({ role: 'user', content: results });
      }

      yield { type: 'done', usage };
    } catch (error) {
      this.logger.error({
        msg: 'llm.chat.failed',
        error: error instanceof Error ? error.message : String(error),
      });
      yield {
        type: 'error',
        message: 'The assistant hit an error while answering.',
      };
    }
  }

  private async runTool(
    toolsByName: Map<string, ChatTool>,
    use: Anthropic.ToolUseBlock,
  ): Promise<Anthropic.ToolResultBlockParam> {
    const tool = toolsByName.get(use.name);
    if (!tool) {
      return {
        type: 'tool_result',
        tool_use_id: use.id,
        is_error: true,
        content: `Unknown tool: ${use.name}`,
      };
    }
    const parsed = tool.inputSchema.safeParse(use.input);
    if (!parsed.success) {
      return {
        type: 'tool_result',
        tool_use_id: use.id,
        is_error: true,
        content: `Invalid input for ${use.name}: ${parsed.error.message}`,
      };
    }
    try {
      const output = await tool.run(parsed.data);
      return { type: 'tool_result', tool_use_id: use.id, content: output };
    } catch (error) {
      return {
        type: 'tool_result',
        tool_use_id: use.id,
        is_error: true,
        content: error instanceof Error ? error.message : 'tool failed',
      };
    }
  }

  private mergeUsage(prev: LlmUsage | null, next: LlmUsage): LlmUsage {
    if (!prev) {
      return next;
    }
    return {
      model: next.model,
      inputTokens: prev.inputTokens + next.inputTokens,
      outputTokens: prev.outputTokens + next.outputTokens,
      cacheReadTokens: prev.cacheReadTokens + next.cacheReadTokens,
      costUsd: prev.costUsd + next.costUsd,
    };
  }

  private toUsage(usage: Anthropic.Messages.Usage, model: string): LlmUsage {
    const inputTokens = usage.input_tokens ?? 0;
    const outputTokens = usage.output_tokens ?? 0;
    const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
    return {
      model,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      costUsd: estimateCostUsd(
        model,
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

/**
 * Raised on a content refusal. Terminal and not model-specific, so it is neither
 * retried nor failed over — another model would refuse the same request.
 */
class RefusalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RefusalError';
  }
}
