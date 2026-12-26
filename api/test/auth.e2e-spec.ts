import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';

/**
 * Auth in oidc mode: the tenant, user and roles come from a verified Bearer
 * JWT, not the X-Provider-Id header. Other e2e specs run in the default header
 * mode; this one flips AUTH_MODE for its own app and restores it afterwards.
 */
const SECRET = 'e2e-dev-secret-at-least-16-chars-long';
const key = new TextEncoder().encode(SECRET);

async function mint(claims: Record<string, unknown>): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

describe('Auth / OIDC mode (e2e)', () => {
  let app: INestApplication;
  const prior: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const k of ['AUTH_MODE', 'AUTH_DEV_SECRET']) {
      prior[k] = process.env[k];
    }
    process.env.AUTH_MODE = 'oidc';
    process.env.AUTH_DEV_SECRET = SECRET;
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    for (const k of ['AUTH_MODE', 'AUTH_DEV_SECRET']) {
      if (prior[k] === undefined) delete process.env[k];
      else process.env[k] = prior[k];
    }
  });

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => `Bearer ${token}`;

  it('rejects a request with no token (401)', async () => {
    await http().get('/applications').expect(401);
  });

  it('rejects a malformed token (401)', async () => {
    await http()
      .get('/applications')
      .set('Authorization', bearer('not-a-jwt'))
      .expect(401);
  });

  it('ignores X-Provider-Id and trusts the token', async () => {
    const token = await mint({
      provider_id: DEFAULT_PROVIDER_ID,
      sub: 'user-1',
      roles: ['staff'],
    });
    // A spoofed header must not matter: the token's provider wins.
    await http()
      .get('/applications')
      .set('X-Provider-Id', randomUUID())
      .set('Authorization', bearer(token))
      .expect(200);
  });

  it('rejects a token for an unknown provider (403)', async () => {
    const token = await mint({
      provider_id: '00000000-0000-4000-8000-0000000000ff',
      sub: 'user-1',
      roles: ['staff'],
    });
    await http()
      .get('/applications')
      .set('Authorization', bearer(token))
      .expect(403);
  });

  it('enforces @Roles: a viewer cannot trigger a compliance check (403)', async () => {
    const viewer = await mint({
      provider_id: DEFAULT_PROVIDER_ID,
      sub: 'viewer-1',
      roles: ['viewer'],
    });
    await http()
      .post(`/applications/${randomUUID()}/compliance-check`)
      .set('Authorization', bearer(viewer))
      .expect(403);
  });

  it('lets staff run the full create \u2192 compliance-check flow', async () => {
    const staff = await mint({
      provider_id: DEFAULT_PROVIDER_ID,
      sub: 'staff-1',
      roles: ['staff'],
    });

    const created = await http()
      .post('/applications')
      .set('Authorization', bearer(staff))
      .send({
        firstName: 'Ada',
        lastName: 'Lovelace',
        dateOfBirth: '1990-01-01',
        phone: '+15550000000',
        addressLine1: '1 Main St',
        city: 'Austin',
        state: 'TX',
        zipCode: '78701',
        eligibilityProgram: 'snap',
      })
      .expect(201);

    const id = (created.body as { id: string }).id;
    await http()
      .post(`/applications/${id}/compliance-check`)
      .set('Authorization', bearer(staff))
      .expect(200);
  });
});
