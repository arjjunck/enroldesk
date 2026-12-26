import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './test-app';
import { DEFAULT_PROVIDER_ID } from '../src/providers/provider.constants';

describe('Assistant (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const chat = () =>
    http().post('/assistant/chat').set('X-Provider-Id', DEFAULT_PROVIDER_ID);

  it('streams SSE and, with no API key, explains the assistant is disabled', async () => {
    const res = await chat()
      .send({ messages: [{ role: 'user', content: 'How many applications?' }] })
      .expect(200);

    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.text).toContain('event: done');
    expect(res.text).toContain('ANTHROPIC_API_KEY');
  });

  it('rejects an empty conversation with 400', async () => {
    await chat().send({ messages: [] }).expect(400);
  });

  it('rejects an invalid role with 400', async () => {
    await chat()
      .send({ messages: [{ role: 'system', content: 'hi' }] })
      .expect(400);
  });

  it('requires the tenant header (400 without it)', async () => {
    await http()
      .post('/assistant/chat')
      .send({ messages: [{ role: 'user', content: 'hi' }] })
      .expect(400);
  });
});
