import { Repository } from 'typeorm';
import { Application } from '../applications/application.entity';
import { ComplianceFinding } from '../compliance/compliance-finding.entity';
import { FakeLlmClient } from '../llm/fake-llm.client';
import { AssistantService, type AssistantSseEvent } from './assistant.service';

function service(llm: FakeLlmClient): AssistantService {
  const apps = {} as Repository<Application>;
  const findings = {} as Repository<ComplianceFinding>;
  return new AssistantService(llm, apps, findings);
}

async function collect(
  gen: AsyncGenerator<AssistantSseEvent>,
): Promise<AssistantSseEvent[]> {
  const events: AssistantSseEvent[] = [];
  for await (const e of gen) {
    events.push(e);
  }
  return events;
}

const PROVIDER = '00000000-0000-4000-8000-00000000000a';
const ask = [{ role: 'user' as const, content: 'How many applications?' }];

describe('AssistantService', () => {
  it('maps LLM stream events to SSE events and always ends with citations + done', async () => {
    const llm = new FakeLlmClient();
    llm.scriptChat([
      { type: 'text', delta: 'Checking' },
      { type: 'tool_use', name: 'search_applications' },
      { type: 'text', delta: ' — 3 found.' },
      { type: 'done', usage: null },
    ]);

    const events = await collect(service(llm).chat(PROVIDER, ask));

    expect(events.map((e) => e.event)).toEqual([
      'token',
      'tool',
      'token',
      'citations',
      'done',
    ]);
    expect(events[0].data).toEqual({ text: 'Checking' });
    expect(events[1].data).toEqual({ name: 'search_applications' });
    expect(events[3].data).toEqual({ applicationIds: [] });
  });

  it('is disabled with no provider and streams a helpful message', async () => {
    const llm = new FakeLlmClient();
    const svc = service(llm);

    expect(svc.enabled).toBe(false);
    const events = await collect(svc.chat(PROVIDER, ask));

    expect(events[0].event).toBe('token');
    expect(String(events[0].data.text)).toContain('ANTHROPIC_API_KEY');
    expect(events.at(-1)?.event).toBe('done');
  });

  it('forwards an error event then terminates', async () => {
    const llm = new FakeLlmClient();
    llm.scriptChat([
      { type: 'error', message: 'boom' },
      { type: 'done', usage: null },
    ]);

    const events = await collect(service(llm).chat(PROVIDER, ask));
    expect(events.map((e) => e.event)).toEqual(['error', 'citations', 'done']);
    expect(events[0].data).toEqual({ message: 'boom' });
  });
});
