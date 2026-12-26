import { z } from 'zod';
import { FakeLlmBatchClient } from './fake-llm-batch.client';
import type { BatchRequestItem } from './llm-batch.interface';

const item: BatchRequestItem = {
  customId: 'app-1',
  system: 'sys',
  userContent: 'content',
  schema: z.object({}),
  schemaName: 'test',
};

describe('FakeLlmBatchClient', () => {
  it('is unavailable by default so bulk runs refuse without a provider', () => {
    expect(new FakeLlmBatchClient().available).toBe(false);
    expect(new FakeLlmBatchClient(true).available).toBe(true);
  });

  it('records submitted batches and returns a job id', async () => {
    const fake = new FakeLlmBatchClient(true);
    const jobId = await fake.submit([item]);

    expect(jobId).toMatch(/^batch_fake_/);
    expect(fake.submitted).toHaveLength(1);
    expect(fake.lastBatch?.[0].customId).toBe('app-1');
  });

  it('reports the scripted status and derives counts from outcomes', async () => {
    const fake = new FakeLlmBatchClient(true);
    fake.setStatus('ended');
    fake.setOutcomes([
      { customId: 'a', status: 'succeeded', text: '{}' },
      { customId: 'b', status: 'errored', text: null, error: 'overloaded' },
    ]);

    const status = await fake.status('batch_fake_1');
    expect(status.status).toBe('ended');
    expect(status.counts.succeeded).toBe(1);
    expect(status.counts.errored).toBe(1);

    const outcomes = await fake.collect('batch_fake_1');
    expect(outcomes).toHaveLength(2);
  });

  it('reports processing while in progress', async () => {
    const fake = new FakeLlmBatchClient(true);
    fake.setStatus('in_progress');
    expect((await fake.status('j')).counts.processing).toBe(1);
  });
});
