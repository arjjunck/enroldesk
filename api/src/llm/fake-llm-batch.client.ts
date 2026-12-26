import type {
  BatchItemOutcome,
  BatchJobStatus,
  BatchRequestItem,
  LlmBatchClient,
} from './llm-batch.interface';

/**
 * In-memory batch client for dev/CI and unit tests. Records submitted items so
 * tests can assert what was sent, and lets tests script the status and
 * outcomes that `status`/`collect` return. `available` is false so production
 * code can refuse to kick off a real bulk run with no provider.
 */
export class FakeLlmBatchClient implements LlmBatchClient {
  /**
   * Defaults to false so production refuses a real bulk run with no provider;
   * tests that exercise the submit/collect path construct it with `true`.
   */
  available: boolean;

  /** Every batch submitted, in order — one entry per `submit` call. */
  readonly submitted: BatchRequestItem[][] = [];

  private jobSeq = 0;
  private scriptedStatus: BatchJobStatus['status'] = 'ended';
  private scriptedOutcomes: BatchItemOutcome[] = [];

  constructor(available = false) {
    this.available = available;
  }

  submit(items: BatchRequestItem[]): Promise<string> {
    this.submitted.push(items);
    this.jobSeq += 1;
    return Promise.resolve(`batch_fake_${this.jobSeq}`);
  }

  status(jobId: string): Promise<BatchJobStatus> {
    return Promise.resolve({
      id: jobId,
      status: this.scriptedStatus,
      counts: {
        processing: this.scriptedStatus === 'ended' ? 0 : 1,
        succeeded: this.scriptedOutcomes.filter((o) => o.status === 'succeeded')
          .length,
        errored: this.scriptedOutcomes.filter((o) => o.status === 'errored')
          .length,
        canceled: 0,
        expired: 0,
      },
    });
  }

  collect(): Promise<BatchItemOutcome[]> {
    return Promise.resolve(this.scriptedOutcomes);
  }

  // --- test helpers ---------------------------------------------------------

  /** Script what the next `status` call reports. */
  setStatus(status: BatchJobStatus['status']): void {
    this.scriptedStatus = status;
  }

  /** Script what `collect` returns. */
  setOutcomes(outcomes: BatchItemOutcome[]): void {
    this.scriptedOutcomes = outcomes;
  }

  /** The most recently submitted batch, or undefined if none. */
  get lastBatch(): BatchRequestItem[] | undefined {
    return this.submitted.at(-1);
  }
}
