import { SetMetadata } from '@nestjs/common';

export const AUDIT_KEY = 'auditAction';

export interface AuditMeta {
  /** Dotted action name, e.g. 'application.create'. */
  action: string;
  /** Resource kind, e.g. 'application'. */
  resourceType?: string;
}

/**
 * Mark a route for the audit log. Only annotated routes are recorded, so the
 * audit trail is a deliberate, reviewable list of sensitive actions rather than
 * noise from every request.
 */
export const Audit = (action: string, resourceType?: string) =>
  SetMetadata(AUDIT_KEY, { action, resourceType } satisfies AuditMeta);
