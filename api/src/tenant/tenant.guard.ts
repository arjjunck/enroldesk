import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { Repository } from 'typeorm';
import { Provider } from '../providers/provider.entity';

/** Request property the guard writes the resolved provider id onto. */
export const PROVIDER_ID_KEY = 'providerId';

/**
 * Resolves the current tenant from the `X-Provider-Id` header and stores it on
 * the request for the `@ProviderId()` decorator to read.
 *
 * This is a placeholder for real auth (4.3): once an OIDC token carries the
 * provider claim, this guard reads it from the token instead of a header and
 * nothing downstream changes. The header is required — there is no silent
 * "no tenant" path.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    @InjectRepository(Provider)
    private readonly providers: Repository<Provider>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | string[] | undefined> }>();

    const raw = req.headers['x-provider-id'];
    const providerId = Array.isArray(raw) ? raw[0] : raw;

    if (!providerId || !isUUID(providerId)) {
      throw new BadRequestException(
        'X-Provider-Id header is required and must be a UUID',
      );
    }

    const exists = await this.providers.existsBy({ id: providerId });
    if (!exists) {
      throw new ForbiddenException('Unknown provider');
    }

    (req as Record<string, unknown>)[PROVIDER_ID_KEY] = providerId;
    return true;
  }
}
