import type { z } from 'zod';
import type { ModelTier } from './model-tier';

/** DI token for the batch LLM seam (mirrors LLM_CLIENT). */
export const LLM_BATCH_CLIENT = 'LLM_BATCH_CLIENT';

/**
 * One structured request in a batch. The schema sets the output format at
 * submit time so the model emits JSON; `collect` returns that JSON as raw text
 * for the caller to validate against the same schema (keeps this seam from
 * having to carry per-item schemas across the submit→collect boundary, which
 * may span processes).
 */
export interface BatchRequestItem {
  /** Matches a result back to its request. Unique within the batch. */
  customId: string;
  system: string;
  userContent: string;
  schema: z.ZodType;
  schemaName: string;
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high';
  tier?: ModelTier;
}

export interface BatchCounts {
  processing: number;
  succeeded: number;
  errored: number;
  canceled: number;
  expired: number;
}

export interface BatchJobStatus {
  id: string;
  /** `ended` means every request reached a terminal state. */
  status: 'in_progress' | 'canceling' | 'ended';
  counts: BatchCounts;
}

/** Terminal outcome of a single batched request. */
export interface BatchItemOutcome {
  customId: string;
  status: 'succeeded' | 'errored' | 'canceled' | 'expired';
  /** Raw JSON text of the model's structured output when succeeded, else null. */
  text: string | null;
  /** Short human-readable reason when not succeeded. */
  error?: string;
}

/**
 * The Anthropic Message Batches API, behind a seam: submit many requests, poll
 * until the job ends, then collect per-request outcomes. Async over minutes and
 * ~50% cheaper — for bulk, non-interactive work only.
 */
export interface LlmBatchClient {
  /** False when no API key is configured (FakeLlmBatchClient in dev/CI). */
  readonly available: boolean;
  /** Submit a batch; returns the provider job id. */
  submit(items: BatchRequestItem[]): Promise<string>;
  /** Current processing status + counts. */
  status(jobId: string): Promise<BatchJobStatus>;
  /** Terminal outcomes, one per request. Only call once status is `ended`. */
  collect(jobId: string): Promise<BatchItemOutcome[]>;
}

/** Thrown when a batch operation is attempted with no real provider. */
export class LlmBatchUnavailableError extends Error {
  constructor() {
    super('The batch LLM client is not available (no ANTHROPIC_API_KEY).');
    this.name = 'LlmBatchUnavailableError';
  }
}
