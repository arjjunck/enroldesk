import { ServiceUnavailableException } from '@nestjs/common';
import { FakeLlmClient } from '../llm/fake-llm.client';
import { FakeLlmBatchClient } from '../llm/fake-llm-batch.client';
import type { BatchItemOutcome } from '../llm/llm-batch.interface';
import { BatchComplianceService } from './batch-compliance.service';
import { ComplianceJudge } from './compliance.judge';
import type { ComplianceService } from './compliance.service';
import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from './compliance-finding.entity';
import type { DraftFinding } from './compliance.types';
import type { MinimisedApplication } from './pii';

const summary: MinimisedApplication = {
  applicationId: 'app-1',
  ageYears: 34,
  state: 'TX',
  zipPrefix: '787',
  eligibilityProgram: 'snap',
  status: 'submitted',
  hasEmail: true,
};

const ruleFinding: DraftFinding = {
  code: FindingCode.MISSING_FIELD,
  severity: FindingSeverity.WARNING,
  source: FindingSource.RULE,
  message: 'A required field is missing.',
  data: null,
};

/** A ComplianceService test double with just the two methods the batch uses. */
function fakeCompliance(): {
  service: ComplianceService;
  buildReviewInputs: jest.Mock;
  saveFindings: jest.Mock;
} {
  const buildReviewInputs = jest
    .fn()
    .mockResolvedValue({ summary, ruleFindings: [ruleFinding] });
  const saveFindings = jest
    .fn()
    .mockImplementation((_p, _id, drafts: DraftFinding[]) =>
      Promise.resolve(drafts),
    );
  return {
    service: {
      buildReviewInputs,
      saveFindings,
    } as unknown as ComplianceService,
    buildReviewInputs,
    saveFindings,
  };
}

function build(available = true) {
  const batch = new FakeLlmBatchClient(available);
  const compliance = fakeCompliance();
  // Judge disabled: deterministic redaction floor only, no model call.
  const judge = new ComplianceJudge(new FakeLlmClient(), false);
  const service = new BatchComplianceService(batch, compliance.service, judge);
  return { service, batch, compliance };
}

function succeeded(customId: string, concerns: unknown): BatchItemOutcome {
  return {
    customId,
    status: 'succeeded',
    text: JSON.stringify(concerns),
  };
}

describe('BatchComplianceService', () => {
  describe('submit', () => {
    it('refuses when no provider is configured', async () => {
      const { service } = build(false);
      await expect(service.submit('prov', ['app-1'])).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('rejects an empty id list', async () => {
      const { service } = build();
      await expect(service.submit('prov', [])).rejects.toThrow();
    });

    it('builds one PII-minimised, deep-tier item per application', async () => {
      const { service, batch, compliance } = build();

      const result = await service.submit('prov', ['app-1', 'app-2']);

      expect(result.submitted).toBe(2);
      expect(result.jobId).toMatch(/^batch_fake_/);
      expect(compliance.buildReviewInputs).toHaveBeenCalledTimes(2);

      const items = batch.lastBatch!;
      expect(items.map((i) => i.customId)).toEqual(['app-1', 'app-2']);
      for (const item of items) {
        expect(item.tier).toBe('deep');
        // Only the minimised summary travels — no raw applicant fields exist in it.
        expect(item.userContent).toContain('"applicationId":"app-1"');
        expect(item.userContent).toContain('"state":"TX"');
        expect(item.userContent).not.toMatch(/firstName|email|addressLine1/);
      }
    });
  });

  describe('collect', () => {
    it('is a no-op while the job is still processing', async () => {
      const { service, batch, compliance } = build();
      batch.setStatus('in_progress');

      const result = await service.collect('prov', 'job-1');

      expect(result).toMatchObject({ persisted: 0, llmDropped: 0 });
      expect(compliance.saveFindings).not.toHaveBeenCalled();
    });

    it('parses, guards, and persists rule + LLM findings', async () => {
      const { service, batch, compliance } = build();
      batch.setStatus('ended');
      batch.setOutcomes([
        succeeded('app-1', {
          needsDeepReview: false,
          findings: [{ severity: 'warning', concern: 'Address looks reused.' }],
        }),
      ]);

      const result = await service.collect('prov', 'job-1');

      expect(result).toMatchObject({ persisted: 1, llmDropped: 0 });
      const [, , drafts] = compliance.saveFindings.mock.calls[0];
      expect(drafts).toHaveLength(2); // one rule + one LLM concern
      const llm = (drafts as DraftFinding[]).find(
        (d) => d.source === FindingSource.LLM,
      );
      expect(llm?.message).toBe('Address looks reused.');
      expect(llm?.promptVersion).toContain('-batch');
    });

    it('still stores rule findings when the LLM output errored', async () => {
      const { service, batch, compliance } = build();
      batch.setStatus('ended');
      batch.setOutcomes([
        {
          customId: 'app-1',
          status: 'errored',
          text: null,
          error: 'overloaded',
        },
      ]);

      const result = await service.collect('prov', 'job-1');

      expect(result).toMatchObject({ persisted: 1, llmDropped: 1 });
      const [, , drafts] = compliance.saveFindings.mock.calls[0];
      expect(drafts).toHaveLength(1);
      expect((drafts as DraftFinding[])[0].source).toBe(FindingSource.RULE);
    });

    it('drops an output that does not match the schema but keeps rule findings', async () => {
      const { service, batch, compliance } = build();
      batch.setStatus('ended');
      batch.setOutcomes([succeeded('app-1', { not: 'the schema' })]);

      const result = await service.collect('prov', 'job-1');

      expect(result).toMatchObject({ persisted: 1, llmDropped: 1 });
      const [, , drafts] = compliance.saveFindings.mock.calls[0];
      expect(drafts).toHaveLength(1);
    });
  });
});
