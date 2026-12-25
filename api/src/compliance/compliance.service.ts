import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Application } from '../applications/application.entity';
import { TenantContext } from '../tenant/tenant-context';
import { ComplianceAgent } from './compliance.agent';
import { ComplianceFinding } from './compliance-finding.entity';
import type { DraftFinding } from './compliance.types';
import { minimiseApplicationForLlm } from './pii';
import {
  type DuplicateMatches,
  runDeterministicRules,
} from './rules/deterministic-rules';
import { ExternalChecksService } from '../external/external-checks.service';

export interface ComplianceCheckResult {
  applicationId: string;
  llmEnabled: boolean;
  findings: ComplianceFinding[];
}

@Injectable()
export class ComplianceService {
  constructor(
    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,
    @InjectRepository(ComplianceFinding)
    private readonly findingRepo: Repository<ComplianceFinding>,
    private readonly agent: ComplianceAgent,
    private readonly tenant: TenantContext,
    private readonly externalChecks: ExternalChecksService,
  ) {}

  // Repositories bound to the request's RLS transaction (or the injected ones
  // outside a request). Both tables carry row-level security, so every read and
  // write below must run on the tenant connection.
  private get applications(): Repository<Application> {
    return this.tenant.scoped(this.applicationRepo);
  }

  private get findings(): Repository<ComplianceFinding> {
    return this.tenant.scoped(this.findingRepo);
  }

  /**
   * Run deterministic rules + the LLM agent, then persist the result. Idempotent:
   * a re-run replaces the previous run's findings for this application. Never
   * touches the application's status — findings are advisory only.
   */
  async runCheck(
    providerId: string,
    applicationId: string,
  ): Promise<ComplianceCheckResult> {
    const application = await this.getApplicationOr404(
      providerId,
      applicationId,
    );
    const now = new Date();

    const duplicates = await this.findDuplicates(application);
    const ruleFindings = runDeterministicRules({
      application,
      now,
      duplicates,
    });

    const summary = minimiseApplicationForLlm(application, now);
    const llmFindings = await this.agent.review(
      summary,
      ruleFindings.map((f) => f.code),
    );

    // Third-party adapters (eligibility verifier + duplicate registry). Receives
    // only the PII-minimised summary, and never throws — a down dependency
    // degrades to an advisory finding rather than failing the run.
    const externalFindings = await this.externalChecks.run(summary);

    const drafts: DraftFinding[] = [
      ...ruleFindings,
      ...llmFindings,
      ...externalFindings,
    ];
    const saved = await this.persist(providerId, applicationId, drafts);

    return { applicationId, llmEnabled: this.agent.enabled, findings: saved };
  }

  async getResult(
    providerId: string,
    applicationId: string,
  ): Promise<ComplianceCheckResult> {
    await this.getApplicationOr404(providerId, applicationId);
    const findings = await this.findings.find({
      where: { applicationId, providerId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return { applicationId, llmEnabled: this.agent.enabled, findings };
  }

  private persist(
    providerId: string,
    applicationId: string,
    drafts: DraftFinding[],
  ): Promise<ComplianceFinding[]> {
    return this.findings.manager.transaction(async (em) => {
      await em.delete(ComplianceFinding, { applicationId, providerId });
      if (drafts.length > 0) {
        const rows = drafts.map((d) =>
          em.create(ComplianceFinding, {
            providerId,
            applicationId,
            code: d.code,
            severity: d.severity,
            source: d.source,
            message: d.message,
            data: d.data,
            promptVersion: d.promptVersion ?? null,
          }),
        );
        await em.save(rows);
      }
      return em.find(ComplianceFinding, {
        where: { applicationId, providerId },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
    });
  }

  private async getApplicationOr404(
    providerId: string,
    id: string,
  ): Promise<Application> {
    const application = await this.applications.findOneBy({ id, providerId });
    if (!application) {
      throw new NotFoundException(`Application ${id} not found`);
    }
    return application;
  }

  /**
   * Find other applications that look like the same subscriber (email, or name +
   * date of birth) or the same household (address). Done in SQL so duplicate
   * detection scales past the current page.
   */
  private async findDuplicates(app: Application): Promise<DuplicateMatches> {
    // Tenant scope: duplicate detection must never match another provider's
    // applications — that would be both a wrong signal and a cross-tenant PII
    // leak. Every row considered belongs to this application's provider.
    const subscriberRows = await this.applications
      .createQueryBuilder('a')
      .select('a.id', 'id')
      .where('a.provider_id = :providerId', { providerId: app.providerId })
      .andWhere('a.id != :id', { id: app.id })
      .andWhere(
        new Brackets((qb) => {
          if (app.email) {
            qb.orWhere('LOWER(a.email) = LOWER(:email)', { email: app.email });
          }
          qb.orWhere(
            '(LOWER(a.first_name) = LOWER(:fn) AND LOWER(a.last_name) = LOWER(:ln) AND a.date_of_birth = :dob)',
            { fn: app.firstName, ln: app.lastName, dob: app.dateOfBirth },
          );
        }),
      )
      .getRawMany<{ id: string }>();

    const householdRows = await this.applications
      .createQueryBuilder('a')
      .select('a.id', 'id')
      .where('a.provider_id = :providerId', { providerId: app.providerId })
      .andWhere('a.id != :id', { id: app.id })
      .andWhere('LOWER(a.address_line1) = LOWER(:addr)', {
        addr: app.addressLine1,
      })
      .andWhere('LOWER(a.city) = LOWER(:city)', { city: app.city })
      .andWhere('a.state = :state', { state: app.state })
      .andWhere('a.zip_code = :zip', { zip: app.zipCode })
      .getRawMany<{ id: string }>();

    return {
      subscriberMatchIds: subscriberRows.map((r) => r.id),
      householdMatchIds: householdRows.map((r) => r.id),
    };
  }
}
