import { FakeLlmClient } from '../llm/fake-llm.client';
import {
  ComplianceAgent,
  COMPLIANCE_AGENT_PROMPT_VERSION,
} from './compliance.agent';
import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from './compliance-finding.entity';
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

describe('ComplianceAgent', () => {
  it('is disabled and returns no concerns when no provider is configured', async () => {
    const llm = new FakeLlmClient();
    const agent = new ComplianceAgent(llm);

    expect(agent.enabled).toBe(false);
    expect(await agent.review(summary, [])).toEqual([]);
    expect(llm.calls).toHaveLength(0);
  });

  it('sends only the minimised summary, never raw PII', async () => {
    const llm = new FakeLlmClient();
    llm.respondWith({ needsDeepReview: false, findings: [] });
    const agent = new ComplianceAgent(llm);

    await agent.review(summary, []);

    const sent = JSON.stringify(llm.calls[0]);
    expect(sent).toContain('application_summary');
    expect(sent).not.toContain('Maria');
    expect(sent).not.toContain('maria@example.com');
  });

  describe('cascade', () => {
    it('resolves on the fast tier when confident and raising nothing', async () => {
      const llm = new FakeLlmClient();
      llm.respondWith({ needsDeepReview: false, findings: [] });
      const agent = new ComplianceAgent(llm);

      const findings = await agent.review(summary, []);

      expect(findings).toEqual([]);
      // Only the cheap pass ran — no escalation to the deep model.
      expect(llm.calls).toHaveLength(1);
      expect(llm.calls[0].tier).toBe('fast');
    });

    it('escalates to the deep tier when the fast pass raises a concern', async () => {
      const llm = new FakeLlmClient();
      llm
        .respondWith({
          needsDeepReview: false,
          findings: [{ severity: 'warning', concern: 'fast concern' }],
        })
        .respondWith({
          needsDeepReview: false,
          findings: [{ severity: 'critical', concern: 'deep concern' }],
        });
      const agent = new ComplianceAgent(llm);

      const findings = await agent.review(summary, []);

      expect(llm.calls.map((c) => c.tier)).toEqual(['fast', 'deep']);
      // The deep pass is authoritative — its findings replace the fast ones.
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({
        code: FindingCode.LLM_CONCERN,
        source: FindingSource.LLM,
        severity: FindingSeverity.CRITICAL,
        message: 'deep concern',
        promptVersion: `${COMPLIANCE_AGENT_PROMPT_VERSION}-deep`,
      });
    });

    it('escalates when the fast pass asks for a deeper look, even with no concerns', async () => {
      const llm = new FakeLlmClient();
      llm.respondWith({ needsDeepReview: true, findings: [] }).respondWith({
        needsDeepReview: false,
        findings: [{ severity: 'info', concern: 'on closer look' }],
      });
      const agent = new ComplianceAgent(llm);

      const findings = await agent.review(summary, []);

      expect(llm.calls.map((c) => c.tier)).toEqual(['fast', 'deep']);
      expect(findings).toHaveLength(1);
      expect(findings[0].message).toBe('on closer look');
    });

    it('keeps the fast concerns when the deep pass fails', async () => {
      const llm = new FakeLlmClient();
      llm
        .respondWith({
          needsDeepReview: false,
          findings: [{ severity: 'warning', concern: 'fast concern' }],
        })
        .failWith(new Error('deep model rate limited'));
      const agent = new ComplianceAgent(llm);

      const findings = await agent.review(summary, []);

      expect(llm.calls.map((c) => c.tier)).toEqual(['fast', 'deep']);
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({
        severity: FindingSeverity.WARNING,
        message: 'fast concern',
        promptVersion: `${COMPLIANCE_AGENT_PROMPT_VERSION}-fast`,
      });
    });

    it('degrades to no concerns when the fast pass fails', async () => {
      const llm = new FakeLlmClient();
      llm.failWith(new Error('rate limited'));
      const agent = new ComplianceAgent(llm);

      expect(await agent.review(summary, [])).toEqual([]);
      expect(llm.calls).toHaveLength(1);
    });
  });

  describe('cascade disabled', () => {
    it('runs the deep tier directly without a triage pass', async () => {
      const llm = new FakeLlmClient();
      llm.respondWith({
        needsDeepReview: false,
        findings: [{ severity: 'warning', concern: 'direct deep concern' }],
      });
      const agent = new ComplianceAgent(llm, false);

      const findings = await agent.review(summary, [
        FindingCode.ELIGIBILITY_UNVERIFIED,
      ]);

      expect(llm.calls).toHaveLength(1);
      expect(llm.calls[0].tier).toBe('deep');
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({
        code: FindingCode.LLM_CONCERN,
        source: FindingSource.LLM,
        severity: FindingSeverity.WARNING,
        promptVersion: `${COMPLIANCE_AGENT_PROMPT_VERSION}-deep`,
      });
    });

    it('degrades to no concerns when the deep call fails', async () => {
      const llm = new FakeLlmClient();
      llm.failWith(new Error('rate limited'));
      const agent = new ComplianceAgent(llm, false);

      expect(await agent.review(summary, [])).toEqual([]);
    });
  });

  describe('multi-agent decomposition', () => {
    // cascade=true is ignored when multiAgent=true.
    const multiAgent = (llm: FakeLlmClient) =>
      new ComplianceAgent(llm, true, true);

    it('fans out to every specialist in parallel and merges findings', async () => {
      const llm = new FakeLlmClient();
      // Responses are consumed in specialist order: injection, document, eligibility.
      llm
        .respondWith({
          findings: [{ severity: 'critical', concern: 'injection attempt' }],
        })
        .respondWith({
          findings: [{ severity: 'warning', concern: 'age/program mismatch' }],
        })
        .respondWith({
          findings: [
            { severity: 'info', concern: 'unusual qualification combo' },
          ],
        });

      const findings = await multiAgent(llm).review(summary, []);

      // One call per specialist, each on its own tier.
      expect(llm.calls.map((c) => c.tier)).toEqual([
        'fast',
        'balanced',
        'deep',
      ]);
      // All three specialists' findings are merged.
      expect(findings).toHaveLength(3);
      expect(findings.map((f) => f.message)).toEqual([
        'injection attempt',
        'age/program mismatch',
        'unusual qualification combo',
      ]);
      // The model never sets code/source — we do.
      expect(
        findings.every(
          (f) =>
            f.code === FindingCode.LLM_CONCERN &&
            f.source === FindingSource.LLM,
        ),
      ).toBe(true);
      expect(findings[0].severity).toBe(FindingSeverity.CRITICAL);
    });

    it('is resilient: one specialist failing does not sink the others', async () => {
      const llm = new FakeLlmClient();
      llm
        .respondWith({
          findings: [{ severity: 'critical', concern: 'injection attempt' }],
        })
        .failWith(new Error('document specialist timed out'))
        .respondWith({
          findings: [{ severity: 'info', concern: 'unusual combo' }],
        });

      const findings = await multiAgent(llm).review(summary, []);

      // The failed specialist contributes nothing; the other two still land.
      expect(llm.calls).toHaveLength(3);
      expect(findings.map((f) => f.message)).toEqual([
        'injection attempt',
        'unusual combo',
      ]);
    });

    it('sends only the minimised summary to every specialist', async () => {
      const llm = new FakeLlmClient();
      llm
        .respondWith({ findings: [] })
        .respondWith({ findings: [] })
        .respondWith({ findings: [] });

      await multiAgent(llm).review(summary, []);

      const sent = JSON.stringify(llm.calls);
      expect(sent).toContain('application_summary');
      expect(sent).not.toContain('Maria');
      expect(sent).not.toContain('maria@example.com');
    });

    it('returns no concerns when no provider is configured', async () => {
      const llm = new FakeLlmClient();
      expect(await multiAgent(llm).review(summary, [])).toEqual([]);
      expect(llm.calls).toHaveLength(0);
    });
  });
});
