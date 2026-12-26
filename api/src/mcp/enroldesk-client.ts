/**
 * Thin HTTP client over the EnrolDesk REST API, used by the MCP server. Keeping
 * the MCP server an adapter over the public API (rather than reaching into the
 * database) means it reuses all the API's validation and behaviour, and it is
 * where we re-apply PII minimisation before handing data to an MCP client.
 */
export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export interface RawApplication {
  id: string;
  dateOfBirth: string;
  state: string;
  zipCode: string;
  eligibilityProgram: string;
  status: string;
  email: string | null;
  createdAt: string;
}

/** De-identified application summary — the only application shape the MCP server emits. */
export interface MinimalApplication {
  id: string;
  ageYears: number | null;
  state: string;
  zipPrefix: string;
  eligibilityProgram: string;
  status: string;
  hasEmail: boolean;
  createdAt: string;
}

export function ageInYears(dateOfBirth: string, now: Date): number | null {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) {
    return null;
  }
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const md = now.getUTCMonth() - dob.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

export function minimiseApplication(
  app: RawApplication,
  now: Date,
): MinimalApplication {
  return {
    id: app.id,
    ageYears: ageInYears(app.dateOfBirth, now),
    state: (app.state ?? '').toUpperCase(),
    zipPrefix: (app.zipCode ?? '').slice(0, 3),
    eligibilityProgram: app.eligibilityProgram,
    status: app.status,
    hasEmail: app.email != null && app.email.length > 0,
    createdAt: app.createdAt,
  };
}

export class EnrolDeskClient {
  constructor(
    private readonly baseUrl: string,
    private readonly providerId: string,
    private readonly fetchImpl: FetchLike,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async request(path: string, method = 'GET'): Promise<unknown> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        // The API is multi-tenant: the MCP server acts for one configured
        // provider and must identify it on every request.
        'X-Provider-Id': this.providerId,
      },
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(
        `EnrolDesk API ${method} ${path} failed (${res.status}): ${text}`,
      );
    }
    return text ? JSON.parse(text) : null;
  }

  async searchApplications(params: {
    status?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    applications: MinimalApplication[];
    nextCursor: string | null;
  }> {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.cursor) query.set('cursor', params.cursor);
    const qs = query.toString();
    const body = (await this.request(`/applications${qs ? `?${qs}` : ''}`)) as {
      items: RawApplication[];
      nextCursor: string | null;
    };
    const now = this.now();
    return {
      applications: body.items.map((a) => minimiseApplication(a, now)),
      nextCursor: body.nextCursor,
    };
  }

  async getApplication(id: string): Promise<MinimalApplication> {
    const app = (await this.request(`/applications/${id}`)) as RawApplication;
    return minimiseApplication(app, this.now());
  }

  async listFindings(applicationId: string): Promise<unknown> {
    // Findings are already PII-free — pass through.
    return this.request(`/applications/${applicationId}/compliance-findings`);
  }

  async runComplianceCheck(applicationId: string): Promise<unknown> {
    return this.request(
      `/applications/${applicationId}/compliance-check`,
      'POST',
    );
  }
}
