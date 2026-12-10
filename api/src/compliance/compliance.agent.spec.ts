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

  it('maps scripted concerns to LLM_CONCERN findings', async () => {
    const llm = new FakeLlmClient();
    llm.respondWith({
      findings: [
        {
          severity: 'warning',
          concern: 'ZIP prefix and program are unusual together',
        },
        { severity: 'info', concern: 'Consider income documentation' },
      ],
    });
    const agent = new ComplianceAgent(llm);

    const findings = await agent.review(summary, [
      FindingCode.ELIGIBILITY_UNVERIFIED,
    ]);

    expect(findings).toHaveLength(2);
    expect(findings[0]).toMatchObject({
      code: FindingCode.LLM_CONCERN,
      source: FindingSource.LLM,
      severity: FindingSeverity.WARNING,
      promptVersion: COMPLIANCE_AGENT_PROMPT_VERSION,
    });
    // The model can only supply severity + text; code/source are set by us.
    expect(findings.every((f) => f.code === FindingCode.LLM_CONCERN)).toBe(
      true,
    );
  });

  it('sends only the minimised summary, never raw PII', async () => {
    const llm = new FakeLlmClient();
    llm.respondWith({ findings: [] });
    const agent = new ComplianceAgent(llm);

    await agent.review(summary, []);

    const sent = JSON.stringify(llm.calls[0]);
    expect(sent).toContain('application_summary');
    expect(sent).not.toContain('Maria');
    expect(sent).not.toContain('maria@example.com');
  });

  it('degrades to no concerns when the LLM call fails', async () => {
    const llm = new FakeLlmClient();
    llm.failWith(new Error('rate limited'));
    const agent = new ComplianceAgent(llm);

    expect(await agent.review(summary, [])).toEqual([]);
  });
});
