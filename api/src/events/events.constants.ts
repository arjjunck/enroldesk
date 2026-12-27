/** BullMQ queue that drives async compliance checks. */
export const COMPLIANCE_QUEUE_NAME = 'compliance';

/** Event emitted when an application is created. */
export const APPLICATION_CREATED = 'application.created';

/** PII-free payload for application.created. */
export interface ApplicationCreatedPayload {
  applicationId: string;
  status: string;
}

/** Job handed to the compliance worker. */
export interface ComplianceJobData {
  providerId: string;
  applicationId: string;
  eventType: string;
}
