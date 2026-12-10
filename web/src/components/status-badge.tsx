import type { ApplicationStatus } from '@/lib/api';

// Tailwind can't see dynamically-built class names, so each status maps to a
// full, literal className string.
const STYLES: Record<ApplicationStatus, { label: string; className: string }> =
  {
    submitted: {
      label: 'Submitted',
      className: 'bg-slate-100 text-slate-700 ring-slate-600/20',
    },
    in_review: {
      label: 'In review',
      className: 'bg-amber-100 text-amber-800 ring-amber-600/30',
    },
    approved: {
      label: 'Approved',
      className: 'bg-green-100 text-green-800 ring-green-600/30',
    },
    rejected: {
      label: 'Rejected',
      className: 'bg-red-100 text-red-800 ring-red-600/30',
    },
  };

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  const { label, className } = STYLES[status];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      {label}
    </span>
  );
}
