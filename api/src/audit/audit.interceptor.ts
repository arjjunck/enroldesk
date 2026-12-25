import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { catchError, from, map, mergeMap, Observable, throwError } from 'rxjs';
import { AuthPrincipal, PRINCIPAL_KEY } from '../auth/auth.types';
import { AUDIT_KEY, type AuditMeta } from './audit.decorator';
import { AuditService } from './audit.service';

/**
 * Records an audit row for any route marked with `@Audit(...)`, both on success
 * and on failure (so a denied or failed attempt is still logged). Declared
 * outermost so it runs after the tenant transaction has settled and writes on
 * its own (owner) connection via AuditService.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditMeta | undefined>(
      AUDIT_KEY,
      context.getHandler(),
    );
    if (!meta) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<{
      method: string;
      params?: Record<string, string>;
      [key: string]: unknown;
    }>();
    const res = http.getResponse<{ statusCode?: number }>();
    const principal = req[PRINCIPAL_KEY] as AuthPrincipal | undefined;

    const write = async (
      statusCode: number,
      resourceId: string | null,
    ): Promise<void> => {
      // The guard always runs first, so a principal is expected; guard anyway.
      if (!principal) return;
      await this.audit.record({
        providerId: principal.providerId,
        actorUserId: principal.userId,
        actorEmail: principal.email ?? null,
        action: meta.action,
        resourceType: meta.resourceType ?? null,
        resourceId,
        method: req.method,
        statusCode,
      });
    };

    const paramId = req.params?.id ?? null;

    // Await the audit write as part of the stream so the row is committed before
    // the response is sent (no fire-and-forget race on shutdown), on both the
    // success and error paths.
    return next.handle().pipe(
      mergeMap((body) =>
        from(write(res.statusCode ?? 200, resourceIdOf(body) ?? paramId)).pipe(
          map(() => body),
        ),
      ),
      catchError((err: unknown) =>
        from(write(statusOf(err), paramId)).pipe(
          mergeMap(() => throwError(() => err)),
        ),
      ),
    );
  }
}

/** A created resource reports its own id in the response body. */
function resourceIdOf(body: unknown): string | null {
  if (body && typeof body === 'object' && 'id' in body) {
    const id = (body as { id: unknown }).id;
    return typeof id === 'string' ? id : null;
  }
  return null;
}

function statusOf(err: unknown): number {
  if (
    err &&
    typeof err === 'object' &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
  ) {
    return (err as { status: number }).status;
  }
  return 500;
}
