import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NewApplicationPage from './page';

// Hoisted so the vi.mock factories (which are hoisted above imports) can see them.
const { push, postMock } = vi.hoisted(() => ({
  push: vi.fn(),
  postMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { POST: postMock } };
});

const VALID = {
  'First name': 'Maria',
  'Last name': 'Lopez',
  'Date of birth': '1985-04-12',
  Phone: '+15125550123',
  Address: '100 Main St',
  City: 'Austin',
  State: 'TX',
  'ZIP code': '78701',
} as const;

function fillValid() {
  for (const [label, value] of Object.entries(VALID)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

describe('NewApplicationPage', () => {
  beforeEach(() => {
    push.mockReset();
    postMock.mockReset();
  });

  it('blocks submission and shows field errors for an empty form', async () => {
    render(<NewApplicationPage />);
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    // Zod resolver reports the required-field errors; the API is never called.
    expect(await screen.findAllByText('Required')).not.toHaveLength(0);
    expect(postMock).not.toHaveBeenCalled();
  });

  it('shows a format error for a bad phone number', async () => {
    render(<NewApplicationPage />);
    fillValid();
    fireEvent.change(screen.getByLabelText('Phone'), {
      target: { value: '555-1234' },
    });
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    expect(
      await screen.findByText(/US number like/i),
    ).toBeInTheDocument();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('submits a valid form and navigates to the created application', async () => {
    postMock.mockResolvedValue({ data: { id: 'abc-123' }, error: undefined });
    render(<NewApplicationPage />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/applications/abc-123'),
    );
    expect(postMock).toHaveBeenCalledWith('/applications', {
      body: expect.objectContaining({
        firstName: 'Maria',
        phone: '+15125550123',
        eligibilityProgram: 'snap',
      }),
    });
  });

  it('surfaces server-side validation errors returned by the API', async () => {
    postMock.mockResolvedValue({
      data: undefined,
      error: { message: ['phone must be a US number'] },
    });
    render(<NewApplicationPage />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    expect(
      await screen.findByText('phone must be a US number'),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
