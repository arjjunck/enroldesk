import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from './compliance-finding.entity';
import type { DraftFinding } from './compliance.types';
import { redactFindings, redactPii } from './finding-guardrail';

const finding = (message: string): DraftFinding => ({
  code: FindingCode.LLM_CONCERN,
  severity: FindingSeverity.INFO,
  source: FindingSource.LLM,
  message,
  data: null,
  promptVersion: 'test',
});

describe('redactPii', () => {
  it('redacts emails, phones, SSNs and long id numbers', () => {
    expect(redactPii('contact a@b.com for details').text).toBe(
      'contact [redacted] for details',
    );
    expect(redactPii('call +1 512-555-0123 now').text).toBe(
      'call [redacted] now',
    );
    expect(redactPii('ssn 123-45-6789 on file').text).toBe(
      'ssn [redacted] on file',
    );
    expect(redactPii('account 1234567 flagged').text).toBe(
      'account [redacted] flagged',
    );
  });

  it('reports which kinds were redacted and leaves clean text alone', () => {
    const clean = redactPii('ZIP prefix 787 and the SNAP program');
    expect(clean.text).toBe('ZIP prefix 787 and the SNAP program');
    expect(clean.redactions).toEqual([]);

    const dirty = redactPii('reach me@x.com or 512-555-0123');
    expect(dirty.redactions).toEqual(['email', 'phone']);
  });
});

describe('redactFindings', () => {
  it('redacts messages but keeps the findings and their other fields', () => {
    const { findings, redactions } = redactFindings([
      finding('duplicate of person at me@x.com'),
      finding('unusual program/age combination'),
    ]);

    expect(findings).toHaveLength(2);
    expect(findings[0].message).toBe('duplicate of person at [redacted]');
    // Untouched finding is returned as-is.
    expect(findings[1].message).toBe('unusual program/age combination');
    // Non-message fields are preserved.
    expect(findings[0].code).toBe(FindingCode.LLM_CONCERN);
    expect(redactions).toEqual(['email']);
  });
});
