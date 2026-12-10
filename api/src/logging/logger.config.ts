import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';

export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Fields that must never appear in plaintext in logs. pino's `redact` replaces
 * them with a censor string wherever they appear at these paths. We cover both
 * request bodies (`req.body.*`) and any one-level-nested object we might log
 * (`*.field`, e.g. `{ application: {...} }`), plus auth headers.
 *
 * The real defence is still "log ids, not people" — but redaction is a backstop
 * for when an application object slips into a log line.
 */
const PII_FIELDS = [
  'firstName',
  'lastName',
  'dateOfBirth',
  'phone',
  'email',
  'addressLine1',
  'zipCode',
];

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  ...PII_FIELDS.map((f) => `req.body.${f}`),
  ...PII_FIELDS.map((f) => `*.${f}`),
];

export function loggerParams(): Params {
  const isDev = process.env.NODE_ENV === 'development';
  return {
    pinoHttp: {
      level: process.env.LOG_LEVEL ?? 'info',
      // Reuse an inbound x-request-id if a proxy set one, else mint a uuid, and
      // echo it on the response so a client (or a log line) can be correlated.
      genReqId: (req: IncomingMessage, res: ServerResponse): string => {
        const incoming = req.headers[REQUEST_ID_HEADER];
        const id =
          (Array.isArray(incoming) ? incoming[0] : incoming) ?? randomUUID();
        res.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
      redact: { paths: REDACT_PATHS, censor: '[redacted]' },
      // Don't log the health-check poller on every interval.
      autoLogging: { ignore: (req: IncomingMessage) => req.url === '/health' },
      // Human-readable logs in local dev; raw JSON everywhere else.
      transport: isDev
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
    },
  };
}
