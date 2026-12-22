'use client';

import { useRef, useState } from 'react';
import { API_URL } from '@/lib/api';

type Role = 'user' | 'assistant';

interface ChatMessage {
  role: Role;
  content: string;
  tools: string[];
  citations: string[];
}

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

function parseSseBlock(block: string): SseEvent | null {
  let event = 'message';
  let data = '';
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      data += line.slice(5).trim();
    }
  }
  if (!data) {
    return null;
  }
  try {
    return { event, data: JSON.parse(data) as Record<string, unknown> };
  } catch {
    return null;
  }
}

export function AssistantChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  function patchLastAssistant(patch: (m: ChatMessage) => ChatMessage) {
    setMessages((prev) => {
      const next = [...prev];
      const i = next.length - 1;
      if (i >= 0 && next[i].role === 'assistant') {
        next[i] = patch(next[i]);
      }
      return next;
    });
  }

  async function send() {
    const question = input.trim();
    if (!question || streaming) {
      return;
    }
    setError(null);
    setInput('');

    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    const outgoing = [...history, { role: 'user' as const, content: question }];

    setMessages((prev) => [
      ...prev,
      { role: 'user', content: question, tools: [], citations: [] },
      { role: 'assistant', content: '', tools: [], citations: [] },
    ]);
    setStreaming(true);

    try {
      const res = await fetch(`${API_URL}/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: outgoing }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Assistant request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        let sep: number;
        while ((sep = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          const ev = parseSseBlock(block);
          if (ev) {
            handleEvent(ev);
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Assistant request failed');
    } finally {
      setStreaming(false);
      logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight });
    }
  }

  function handleEvent(ev: SseEvent) {
    switch (ev.event) {
      case 'token':
        patchLastAssistant((m) => ({
          ...m,
          content: m.content + String(ev.data.text ?? ''),
        }));
        break;
      case 'tool':
        patchLastAssistant((m) => ({
          ...m,
          tools: [...m.tools, String(ev.data.name ?? '')],
        }));
        break;
      case 'citations':
        patchLastAssistant((m) => ({
          ...m,
          citations: (ev.data.applicationIds as string[]) ?? [],
        }));
        break;
      case 'error':
        setError(String(ev.data.message ?? 'Assistant error'));
        break;
    }
  }

  return (
    <div className="flex h-[70vh] flex-col rounded-lg border border-slate-200 bg-white">
      <div
        ref={logRef}
        className="flex-1 space-y-4 overflow-y-auto p-4"
        data-testid="assistant-log"
      >
        {messages.length === 0 && (
          <p className="text-sm text-slate-500">
            Ask about applications and compliance findings. The assistant is
            read-only and works over de-identified data, so it refers to
            applications by id.
          </p>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={m.role === 'user' ? 'text-right' : 'text-left'}
          >
            <div
              className={`inline-block max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                m.role === 'user'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-900'
              }`}
            >
              {m.content || (m.role === 'assistant' && streaming ? '…' : '')}
            </div>
            {m.tools.length > 0 && (
              <div className="mt-1 text-xs text-slate-400">
                used: {m.tools.join(', ')}
              </div>
            )}
            {m.citations.length > 0 && (
              <div className="mt-1 text-xs text-slate-500" data-testid="citations">
                citations: {m.citations.join(', ')}
              </div>
            )}
          </div>
        ))}
      </div>

      {error && (
        <p className="px-4 pb-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <form
        className="flex gap-2 border-t border-slate-200 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
          placeholder="Ask the assistant…"
          aria-label="Message"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
        />
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          disabled={streaming || input.trim().length === 0}
        >
          {streaming ? 'Thinking…' : 'Send'}
        </button>
      </form>
    </div>
  );
}
