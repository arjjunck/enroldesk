import createClient from 'openapi-fetch';
import type { components, paths } from './api-types';

// The browser must reach the API at a host-reachable URL (NEXT_PUBLIC_API_URL,
// baked at build time). Server Components run inside the web container and must
// reach it over the internal network (API_URL_INTERNAL, read at runtime, e.g.
// http://api:4000 in Docker). In local dev both default to localhost:4000, so
// nothing special is needed outside Docker.
const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export const API_URL =
  typeof window === 'undefined'
    ? (process.env.API_URL_INTERNAL ?? PUBLIC_API_URL)
    : PUBLIC_API_URL;

/**
 * Typed API client generated from the NestJS OpenAPI schema.
 * Regenerate types with `npm run gen:api` (needs the API running on :4000).
 *
 * No hand-written request/response types live in the web app — they all come
 * from ./api-types, so a backend contract change surfaces here as a TS error.
 */
export const api = createClient<paths>({ baseUrl: API_URL });

export type Application = components['schemas']['Application'];
export type CreateApplicationInput =
  components['schemas']['CreateApplicationDto'];
export type PaginatedApplications =
  components['schemas']['PaginatedApplicationsDto'];
export type ApplicationStatus = Application['status'];
export type EligibilityProgram = Application['eligibilityProgram'];

// `as const satisfies` keeps these as readonly tuples (so z.enum accepts them)
// while still checking every value against the generated API types.
export const APPLICATION_STATUSES = [
  'submitted',
  'in_review',
  'approved',
  'rejected',
] as const satisfies readonly ApplicationStatus[];

export const ELIGIBILITY_PROGRAMS = [
  'snap',
  'medicaid',
  'ssi',
  'fpha',
  'veterans_pension',
  'income',
] as const satisfies readonly EligibilityProgram[];

export const PROGRAM_LABELS: Record<EligibilityProgram, string> = {
  snap: 'SNAP',
  medicaid: 'Medicaid',
  ssi: 'SSI',
  fpha: 'Federal Public Housing Assistance',
  veterans_pension: 'Veterans Pension',
  income: 'Income (≤135% FPG)',
};
