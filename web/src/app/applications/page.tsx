import Link from 'next/link';
import { Suspense } from 'react';
import { StatusBadge } from '@/components/status-badge';
import {
  api,
  APPLICATION_STATUSES,
  PROGRAM_LABELS,
  type ApplicationStatus,
} from '@/lib/api';

type SearchParams = PageProps<'/applications'>['searchParams'];

const FILTERS: { label: string; value: ApplicationStatus | undefined }[] = [
  { label: 'All', value: undefined },
  ...APPLICATION_STATUSES.map((s) => ({
    label: s.replace('_', ' '),
    value: s,
  })),
];

function filterHref(status: ApplicationStatus | undefined): string {
  return status ? `/applications?status=${status}` : '/applications';
}

function nextHref(
  status: ApplicationStatus | undefined,
  cursor: string,
): string {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  params.set('cursor', cursor);
  return `/applications?${params.toString()}`;
}

export default function ApplicationsPage(props: PageProps<'/applications'>) {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        Applications
      </h1>
      <Suspense fallback={<ListSkeleton />}>
        <ApplicationsList searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function ApplicationsList({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const status =
    typeof sp.status === 'string' &&
    APPLICATION_STATUSES.includes(sp.status as ApplicationStatus)
      ? (sp.status as ApplicationStatus)
      : undefined;
  const cursor = typeof sp.cursor === 'string' ? sp.cursor : undefined;

  const { data, error } = await api.GET('/applications', {
    params: { query: { status, cursor, limit: 25 } },
  });

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const active = f.value === status;
          return (
            <Link
              key={f.label}
              href={filterHref(f.value)}
              className={`rounded-full px-3 py-1 text-sm capitalize ring-1 ring-inset ${
                active
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          Couldn&apos;t load applications. Is the API running on{' '}
          <code>:4000</code>?
        </div>
      ) : data.items.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          No applications{status ? ` with status “${status}”` : ''} yet.{' '}
          <Link
            href="/applications/new"
            className="font-medium text-slate-900 underline"
          >
            Create one
          </Link>
          .
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Applicant</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Program</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link
                        href={`/applications/${a.id}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        {a.firstName} {a.lastName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {a.city}, {a.state}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {PROGRAM_LABELS[a.eligibilityProgram]}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {a.createdAt.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-slate-500">
              Showing {data.items.length}
              {cursor ? ' more' : ''}
            </span>
            <div className="flex gap-2">
              {cursor && (
                <Link
                  href={filterHref(status)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-100"
                >
                  ← Newest
                </Link>
              )}
              {data.nextCursor && (
                <Link
                  href={nextHref(status, data.nextCursor)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-100"
                >
                  Next page →
                </Link>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="mb-4 flex gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-7 w-20 rounded-full bg-slate-200" />
        ))}
      </div>
      <div className="h-64 rounded-lg border border-slate-200 bg-white" />
    </div>
  );
}
