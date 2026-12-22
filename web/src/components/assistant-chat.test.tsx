import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistantChat } from './assistant-chat';

vi.mock('@/lib/api', () => ({ API_URL: 'http://api.test' }));

function sseResponse(blocks: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const block of blocks) {
        controller.enqueue(encoder.encode(block));
      }
      controller.close();
    },
  });
  return { ok: true, status: 200, body: stream } as unknown as Response;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AssistantChat', () => {
  it('streams tokens into an assistant message and shows citations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        'event: token\ndata: {"text":"Hello"}\n\n',
        'event: tool\ndata: {"name":"search_applications"}\n\n',
        'event: token\ndata: {"text":" world"}\n\n',
        'event: citations\ndata: {"applicationIds":["app-1","app-2"]}\n\n',
        'event: done\ndata: {}\n\n',
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<AssistantChat />);
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'How many applications?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText('Hello world')).toBeInTheDocument();
    });
    expect(screen.getByTestId('citations')).toHaveTextContent(
      'citations: app-1, app-2',
    );
    expect(screen.getByText(/used: search_applications/)).toBeInTheDocument();

    // Posts the conversation to the assistant endpoint.
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/assistant/chat',
      expect.objectContaining({ method: 'POST' }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages.at(-1)).toEqual({
      role: 'user',
      content: 'How many applications?',
    });
  });

  it('surfaces an error when the request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, body: null } as Response),
    );

    render(<AssistantChat />);
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'hi' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/failed/i);
    });
  });
});
