import { UnauthorizedException } from '@nestjs/common';
import { SignJWT } from 'jose';
import type { AuthConfig } from './auth.config';
import { AuthService } from './auth.service';

const SECRET = 'test-dev-secret-at-least-16-chars-long';
const key = new TextEncoder().encode(SECRET);
const PROVIDER = '00000000-0000-4000-8000-00000000000a';

interface MintOptions {
  secret?: Uint8Array;
  issuer?: string;
  audience?: string;
  expiresIn?: string;
}

async function mint(
  claims: Record<string, unknown>,
  opts: MintOptions = {},
): Promise<string> {
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '5m');
  if (opts.issuer) jwt.setIssuer(opts.issuer);
  if (opts.audience) jwt.setAudience(opts.audience);
  return jwt.sign(opts.secret ?? key);
}

describe('AuthService (HS256 dev mode)', () => {
  const config: AuthConfig = { mode: 'oidc', devSecret: SECRET };
  const service = new AuthService(config);

  it('maps a valid token to a principal', async () => {
    const token = await mint({
      provider_id: PROVIDER,
      sub: 'user-123',
      email: 'staff@example.com',
      roles: ['staff', 'admin'],
    });

    const principal = await service.verify(token);

    expect(principal).toEqual({
      providerId: PROVIDER,
      userId: 'user-123',
      email: 'staff@example.com',
      roles: ['staff', 'admin'],
    });
  });

  it('defaults roles to an empty array when the claim is absent', async () => {
    const token = await mint({ provider_id: PROVIDER, sub: 'u' });
    const principal = await service.verify(token);
    expect(principal.roles).toEqual([]);
  });

  it('rejects a token signed with the wrong secret', async () => {
    const token = await mint(
      { provider_id: PROVIDER, sub: 'u' },
      { secret: new TextEncoder().encode('another-secret-16-chars-xx') },
    );
    await expect(service.verify(token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an expired token', async () => {
    const token = await mint(
      { provider_id: PROVIDER, sub: 'u' },
      { expiresIn: '-1m' },
    );
    await expect(service.verify(token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a token missing the provider_id claim', async () => {
    const token = await mint({ sub: 'u', roles: ['staff'] });
    await expect(service.verify(token)).rejects.toThrow(/provider_id/);
  });
});

describe('AuthService issuer/audience checks', () => {
  const config: AuthConfig = {
    mode: 'oidc',
    devSecret: SECRET,
    issuer: 'https://idp.example.com/',
    audience: 'enroldesk-api',
  };
  const service = new AuthService(config);

  it('accepts a token with the configured issuer and audience', async () => {
    const token = await mint(
      { provider_id: PROVIDER, sub: 'u' },
      { issuer: 'https://idp.example.com/', audience: 'enroldesk-api' },
    );
    await expect(service.verify(token)).resolves.toMatchObject({
      providerId: PROVIDER,
    });
  });

  it('rejects a token from a different issuer', async () => {
    const token = await mint(
      { provider_id: PROVIDER, sub: 'u' },
      { issuer: 'https://evil.example.com/', audience: 'enroldesk-api' },
    );
    await expect(service.verify(token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
