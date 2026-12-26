import type { DraftFinding } from './compliance.types';

/**
 * Deterministic output guardrail for LLM-produced findings.
 *
 * The agent is told never to echo PII and never to decide an outcome, and its
 * output schema only lets it emit {severity, concern}. But a model can still
 * slip a stray email or phone number into free text, so we never trust the
 * prompt alone — this is the reliable floor that runs on *every* LLM finding,
 * with or without the (optional) LLM-as-judge critic on top.
 *
 * It redacts direct identifiers from the finding message. It does not drop
 * findings — a concern is still worth surfacing to a human; only the leaked
 * identifier is removed.
 */

const REDACTION = '[redacted]';

// Order matters: emails before the bare phone/number patterns so an address
// isn't half-eaten by the digit rules.
const PII_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'email', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  // US-style phone numbers: +1, grouping, separators.
  {
    label: 'phone',
    pattern: /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  },
  // SSN-like 9-digit groups.
  { label: 'ssn', pattern: /\b\d{3}-\d{2}-\d{4}\b/g },
  // Any remaining long digit run (account/ID numbers); 7+ digits.
  { label: 'long-number', pattern: /\b\d{7,}\b/g },
];

export interface RedactionResult {
  text: string;
  redactions: string[];
}

/** Redact direct identifiers from free text. Returns the labels redacted. */
export function redactPii(text: string): RedactionResult {
  const redactions: string[] = [];
  let out = text;
  for (const { label, pattern } of PII_PATTERNS) {
    out = out.replace(pattern, () => {
      redactions.push(label);
      return REDACTION;
    });
  }
  return { text: out, redactions };
}

export interface GuardrailResult {
  findings: DraftFinding[];
  /** Labels of identifiers redacted across all findings (for logging). */
  redactions: string[];
}

/** Apply PII redaction to every finding's message. */
export function redactFindings(findings: DraftFinding[]): GuardrailResult {
  const redactions: string[] = [];
  const guarded = findings.map((f) => {
    const result = redactPii(f.message);
    redactions.push(...result.redactions);
    return result.redactions.length > 0 ? { ...f, message: result.text } : f;
  });
  return { findings: guarded, redactions };
}
