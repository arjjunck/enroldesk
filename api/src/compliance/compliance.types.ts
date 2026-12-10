import {
  FindingCode,
  FindingSeverity,
  FindingSource,
} from './compliance-finding.entity';

/**
 * A finding before it is persisted — produced by either a deterministic rule or
 * the LLM agent. The service maps these to ComplianceFinding rows.
 */
export interface DraftFinding {
  code: FindingCode;
  severity: FindingSeverity;
  source: FindingSource;
  message: string;
  data: Record<string, unknown> | null;
  promptVersion?: string | null;
}
