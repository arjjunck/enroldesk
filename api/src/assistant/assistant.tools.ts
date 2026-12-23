import { Repository } from 'typeorm';
import { z } from 'zod';
import {
  Application,
  ApplicationStatus,
} from '../applications/application.entity';
import { ComplianceFinding } from '../compliance/compliance-finding.entity';
import { minimiseApplicationForLlm } from '../compliance/pii';
import type { ChatTool } from '../llm/llm-client.interface';

const SEARCH_LIMIT = 20;

/**
 * Build the assistant's READ-ONLY tool set. Every tool only queries; none
 * mutates state or touches an application's status (hard rule: the assistant
 * advises, humans decide). Results are PII-minimised — the LLM is a third party,
 * so it only ever sees de-identified summaries and ids, never names/emails.
 *
 * `citedIds` collects every application id the tools surfaced, so the service
 * can return citations with the answer.
 */
export function createAssistantTools(
  applications: Repository<Application>,
  findings: Repository<ComplianceFinding>,
  citedIds: Set<string>,
  now: Date,
  providerId: string,
): ChatTool[] {
  return [
    {
      name: 'search_applications',
      description:
        'List applications (most recent first), optionally filtered by status. Returns de-identified summaries with ids.',
      inputSchema: z.object({
        status: z
          .enum(['submitted', 'in_review', 'approved', 'rejected'])
          .optional(),
        limit: z.number().int().min(1).max(SEARCH_LIMIT).optional(),
      }),
      run: async (input) => {
        const { status, limit } = input as {
          status?: ApplicationStatus;
          limit?: number;
        };
        const qb = applications
          .createQueryBuilder('a')
          .where('a.provider_id = :providerId', { providerId })
          .orderBy('a.created_at', 'DESC')
          .take(limit ?? SEARCH_LIMIT);
        if (status) {
          qb.andWhere('a.status = :status', { status });
        }
        const rows = await qb.getMany();
        const summaries = rows.map((a) => {
          citedIds.add(a.id);
          return minimiseApplicationForLlm(a, now);
        });
        return JSON.stringify({
          count: summaries.length,
          applications: summaries,
        });
      },
    },
    {
      name: 'get_application',
      description:
        'Get a single application by id as a de-identified summary (age, state, ZIP prefix, program, status).',
      inputSchema: z.object({ id: z.string().uuid() }),
      run: async (input) => {
        const { id } = input as { id: string };
        const app = await applications.findOneBy({ id, providerId });
        if (!app) {
          return JSON.stringify({ error: 'not_found', id });
        }
        citedIds.add(app.id);
        return JSON.stringify(minimiseApplicationForLlm(app, now));
      },
    },
    {
      name: 'list_compliance_findings',
      description:
        'List stored compliance findings (code, severity, source, message) for an application id.',
      inputSchema: z.object({ applicationId: z.string().uuid() }),
      run: async (input) => {
        const { applicationId } = input as { applicationId: string };
        const rows = await findings.find({
          where: { applicationId, providerId },
          order: { createdAt: 'ASC' },
        });
        citedIds.add(applicationId);
        return JSON.stringify({
          applicationId,
          findings: rows.map((f) => ({
            code: f.code,
            severity: f.severity,
            source: f.source,
            message: f.message,
          })),
        });
      },
    },
  ];
}
