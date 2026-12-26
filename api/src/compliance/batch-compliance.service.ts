import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type BatchItemOutcome,
  type BatchJobStatus,
  type BatchRequestItem,
  LLM_BATCH_CLIENT,
  type LlmBatchClient,
} from '../llm/llm-batch.interface';
import {
  agentOutputSchema,
  COMPLIANCE_AGENT_PROMPT_VERSION,
  COMPLIANCE_SYSTEM_PROMPT,
} from './compliance.agent';
import { ComplianceJudge } from './compliance.judge';
import { ComplianceService } from './compliance.service';
import type { DraftFinding } from './compliance.types';
import { buildReviewUserContent, mapConcernsToFindings } from './specialists';

export interface BatchSubmitResult {
  jobId: string;
  submitted: number;
}

export interface BatchCollectResult {
  jobId: string;
  status: BatchJobStatus['status'];
  /** Applications whose findings were stored (rule findings always; LLM when usable). */
  persisted: number;
  /** Applications whose LLM half was unusable (errored/expired/invalid) — rule findings still stored. */
  llmDropped: number;
}

/**
 * Bulk compliance review over the Anthropic Message Batches API — ~50% cheaper,
 * async over minutes, for non-interactive "check N applications" work. Submit
 * returns a job id; poll `status`; once ended, `collect` parses each result,
 * runs it through the same guardrail as the live path, and persists.
 *
 * Safety invariants are identical to the live check: only PII-minimised
 * summaries leave the service, the model only emits advisory concerns, and
 * nothing here ever changes an application's status.
 */
@Injectable()
export class BatchComplianceService {
  private readonly logger = new Logger(BatchComplianceService.name);
  private readonly promptVersion = `${COMPLIANCE_AGENT_PROMPT_VERSION}-batch`;

  constructor(
    @Inject(LLM_BATCH_CLIENT) private readonly batch: LlmBatchClient,
    private readonly compliance: ComplianceService,
    private readonly judge: ComplianceJudge,
  ) {}

  /** Submit a batch of application reviews. Returns the provider job id. */
  async submit(
    providerId: string,
    applicationIds: string[],
  ): Promise<BatchSubmitResult> {
    if (!this.batch.available) {
      throw new ServiceUnavailableException(
        'Batch review is unavailable (no LLM provider configured).',
      );
    }
    if (applicationIds.length === 0) {
      throw new BadRequestException('Provide at least one application id.');
    }

    const items: BatchRequestItem[] = [];
    for (const applicationId of applicationIds) {
      // 404s here (bad id) before we spend a batch submission.
      const { summary, ruleFindings } = await this.compliance.buildReviewInputs(
        providerId,
        applicationId,
      );
      items.push({
        customId: applicationId,
        system: COMPLIANCE_SYSTEM_PROMPT,
        userContent: buildReviewUserContent(
          summary,
          ruleFindings.map((f) => f.code),
        ),
        schema: agentOutputSchema,
        schemaName: 'compliance_concerns',
        maxTokens: 2000,
        effort: 'high',
        tier: 'deep',
      });
    }

    const jobId = await this.batch.submit(items);
    this.logger.log({
      msg: 'compliance.batch.submitted',
      jobId,
      count: items.length,
    });
    return { jobId, submitted: items.length };
  }

  status(jobId: string): Promise<BatchJobStatus> {
    return this.batch.status(jobId);
  }

  /**
   * Collect a finished batch and persist its findings. A no-op (persisted 0)
   * while the job is still processing. Per application: re-derive the
   * deterministic findings (reproducible), parse + guard the LLM output, and
   * store the merged set. An item whose LLM half failed still gets its rule
   * findings stored.
   */
  async collect(
    providerId: string,
    jobId: string,
  ): Promise<BatchCollectResult> {
    const job = await this.batch.status(jobId);
    if (job.status !== 'ended') {
      return { jobId, status: job.status, persisted: 0, llmDropped: 0 };
    }

    const outcomes = await this.batch.collect(jobId);
    let persisted = 0;
    let llmDropped = 0;

    for (const outcome of outcomes) {
      const { summary, ruleFindings } = await this.compliance.buildReviewInputs(
        providerId,
        outcome.customId,
      );

      const llmConcerns = this.parseConcerns(outcome);
      let guardedLlm: DraftFinding[] = [];
      if (llmConcerns) {
        guardedLlm = await this.judge.guard(summary, llmConcerns);
      } else {
        llmDropped += 1;
      }

      await this.compliance.saveFindings(providerId, outcome.customId, [
        ...ruleFindings,
        ...guardedLlm,
      ]);
      persisted += 1;
    }

    this.logger.log({
      msg: 'compliance.batch.collected',
      jobId,
      persisted,
      llmDropped,
    });
    return { jobId, status: 'ended', persisted, llmDropped };
  }

  /**
   * Parse one outcome's structured output into draft findings, or null when the
   * request failed or the output did not match the schema (logged, rule
   * findings are kept by the caller).
   */
  private parseConcerns(outcome: BatchItemOutcome): DraftFinding[] | null {
    if (outcome.status !== 'succeeded' || !outcome.text) {
      this.logger.warn({
        msg: 'compliance.batch.item_failed',
        applicationId: outcome.customId,
        status: outcome.status,
        reason: outcome.error,
      });
      return null;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(outcome.text);
    } catch {
      raw = null;
    }
    const parsed = agentOutputSchema.safeParse(raw);
    if (!parsed.success) {
      this.logger.warn({
        msg: 'compliance.batch.invalid_output',
        applicationId: outcome.customId,
      });
      return null;
    }
    return mapConcernsToFindings(parsed.data.findings, this.promptVersion);
  }
}
