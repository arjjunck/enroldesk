import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './status-badge';
import { APPLICATION_STATUSES, type ApplicationStatus } from '@/lib/api';

const LABELS: Record<ApplicationStatus, string> = {
  submitted: 'Submitted',
  in_review: 'In review',
  approved: 'Approved',
  rejected: 'Rejected',
};

describe('StatusBadge', () => {
  it('renders a human-readable label for every status', () => {
    for (const status of APPLICATION_STATUSES) {
      const { unmount } = render(<StatusBadge status={status} />);
      expect(screen.getByText(LABELS[status])).toBeInTheDocument();
      unmount();
    }
  });

  it('applies the status-specific colour classes', () => {
    render(<StatusBadge status="approved" />);
    expect(screen.getByText('Approved').className).toContain('bg-green-100');

    cleanupAndRender('rejected');
    expect(screen.getByText('Rejected').className).toContain('bg-red-100');
  });
});

function cleanupAndRender(status: ApplicationStatus) {
  render(<StatusBadge status={status} />);
}
