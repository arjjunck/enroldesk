import type { z } from 'zod';
import type { ModelTier } from './model-tier';

/** DI token for the LlmClient implementation (Anthropic in prod, Fake otherwise). */
export const LLM_CLIENT = 'LLM_CLIENT';

export interface StructuredPromptMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface StructuredCompletionRequest<T> {
  /** Stable system prompt (kept first so it can be cached). */
  system: string;
  messages: StructuredPromptMessage[];
  /** Schema the model output must satisfy; invalid output is rejected/retried. */
  schema: z.ZodType<T>;
  /** Short name for the output format and logs, e.g. "compliance_findings". */
  schemaName: string;
  /** Version of the prompt, logged for traceability (e.g. "compliance-v1"). */
  promptVersion: string;
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Capability tier to route this call to; falls back to the default model. */
  tier?: ModelTier;
}

export interface LlmUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUsd: number;
}

export interface StructuredCompletionResult<T> {
  data: T;
  usage: LlmUsage;
  promptVersion: string;
}

// --- Streaming chat with read-only tools (staff assistant, 3.5) ---

/** A read-only tool the assistant may call. `run` must never mutate state. */
export interface ChatTool {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  run: (input: unknown) => Promise<string>;
}

export interface ChatRequest {
  system: string;
  messages: StructuredPromptMessage[];
  tools: ChatTool[];
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Capability tier to route this call to; falls back to the default model. */
  tier?: ModelTier;
}

/** Events streamed back from a chat turn (surfaced to the client as SSE). */
export type ChatStreamEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_use'; name: string }
  | { type: 'error'; message: string }
  | { type: 'done'; usage: LlmUsage | null };

/**
 * Narrow seam the app depends on instead of the Anthropic SDK directly.
 * Mirrors EF Core's `DbContext`-behind-an-interface idea: swap the real client
 * for a fake in tests and dev, with no provider leaking into business code.
 */
export interface LlmClient {
  /** True when a real provider is configured; false for the no-op fake. */
  readonly available: boolean;

  completeStructured<T>(
    request: StructuredCompletionRequest<T>,
  ): Promise<StructuredCompletionResult<T>>;

  /** Stream a chat turn, running the read-only tool loop to completion. */
  chatStream(request: ChatRequest): AsyncGenerator<ChatStreamEvent>;
}

/** Thrown when structured completion is requested but no provider is configured. */
export class LlmUnavailableError extends Error {
  constructor(
    message = 'No LLM provider configured (set ANTHROPIC_API_KEY to enable).',
  ) {
    super(message);
    this.name = 'LlmUnavailableError';
  }
}
