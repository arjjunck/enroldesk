import { FakeLlmClient } from '../llm/fake-llm.client';
import { ComplianceJudge } from './compliance.judge';
import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from './compliance-finding.entity';
import type { DraftFinding } from './compliance.types';
import type { MinimisedApplication } from './pii';

const summary: MinimisedApplication = {
  applicationId: 'app-1',
  ageYears: 40,
  state: 'TX',
  zipPrefix: '787',
  eligibilityProgram: 'income',
  status: 'submitted',
  hasEmail: true,
};

const finding = (message: string): DraftFinding => ({
  code: FindingCode.LLM_CONCERN,
  severity: FindingSeverity.WARNING,
  source: FindingSource.LLM,
  message,
  data: null,
  promptVersion: 'agent',
});

describe('ComplianceJudge', () => {
  it('returns immediately for an empty finding set', async () => {
    const llm = new FakeLlmClient();
    const judge = new ComplianceJudge(llm, true);

    expect(await judge.guard(summary, [])).toEqual([]);
    expect(llm.calls).toHaveLength(0);
  });

  describe('deterministic floor (always on)', () => {
    it('redacts PII even with no provider and the critic disabled', async () => {
      const llm = new FakeLlmClient(); // not available
      const judge = new ComplianceJudge(llm); // llm judge disabled

      const out = await judge.guard(summary, [
        finding('possible duplicate — same email me@x.com'),
      ]);

      expect(out[0].message).toBe('possible duplicate — same email [redacted]');
      expect(llm.calls).toHaveLength(0);
    });
  });

  describe('LLM critic', () => {
    it('drops concerns the critic rejects, keeps the rest', async () => {
      const llm = new FakeLlmClient();
      llm.respondWith({
        verdicts: [
          { index: 0, keep: true },
          { index: 1, keep: false, reason: 'restates a rule finding' },
        ],
      });
      const judge = new ComplianceJudge(llm, true);

      const out = await judge.guard(summary, [
        finding('subtle eligibility concern'),
        finding('duplicate of UNDER_18 rule'),
      ]);

      expect(out).toHaveLength(1);
      expect(out[0].message).toBe('subtle eligibility concern');
    });

    it('defaults to KEEP when a verdict is missing for an index', async () => {
      const llm = new FakeLlmClient();
      llm.respondWith({ verdicts: [{ index: 1, keep: false }] });
      const judge = new ComplianceJudge(llm, true);

      const out = await judge.guard(summary, [
        finding('concern A'),
        finding('concern B'),
      ]);

      // index 0 had no verdict → kept; index 1 explicitly dropped.
      expect(out.map((f) => f.message)).toEqual(['concern A']);
    });

    it('redacts PII before the critic sees the concerns', async () => {
      const llm = new FakeLlmClient();
      llm.respondWith({ verdicts: [{ index: 0, keep: true }] });
      const judge = new ComplianceJudge(llm, true);

      await judge.guard(summary, [finding('same phone +1 512-555-0123')]);

      const sent = JSON.stringify(llm.calls[0]);
      expect(sent).toContain('[redacted]');
      expect(sent).not.toContain('512-555-0123');
    });

    it('fails open to the redacted findings when the critic errors', async () => {
      const llm = new FakeLlmClient();
      llm.failWith(new Error('judge model unavailable'));
      const judge = new ComplianceJudge(llm, true);

      const out = await judge.guard(summary, [
        finding('concern with email me@x.com'),
        finding('another concern'),
      ]);

      // Nothing dropped on an outage; PII still redacted by the floor.
      expect(out).toHaveLength(2);
      expect(out[0].message).toBe('concern with email [redacted]');
    });
  });
});
