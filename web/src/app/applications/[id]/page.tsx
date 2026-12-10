import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { StatusBadge } from '@/components/status-badge';
import { api, PROGRAM_LABELS } from '@/lib/api';

type Params = PageProps<'/applications/[id]'>['params'];

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-slate-100 py-3 last:border-0 sm:grid sm:grid-cols-3 sm:gap-4">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-900 sm:col-span-2 sm:mt-0">
        {value}
      </dd>
    </div>
  );
}

export default function ApplicationDetailPage(
  props: PageProps<'/applications/[id]'>,
) {
  return (
    <div>
      <Link
        href="/applications"
        className="text-sm text-slate-500 hover:underline"
      >
        ← Back to applications
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <ApplicationDetail params={props.params} />
      </Suspense>
    </div>
  );
}

async function ApplicationDetail({ params }: { params: Params }) {
  const { id } = await params;
  const { data, error } = await api.GET('/applications/{id}', {
    params: { path: { id } },
  });

  if (error || !data) {
    notFound();
  }

  return (
    <>
      <div className="mt-2 mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">
          {data.firstName} {data.lastName}
        </h1>
        <StatusBadge status={data.status} />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white px-6 py-2">
        <dl>
          <Field label="Date of birth" value={data.dateOfBirth} />
          <Field label="Email" value={data.email ?? '—'} />
          <Field label="Phone" value={data.phone} />
          <Field
            label="Address"
            value={`${data.addressLine1}, ${data.city}, ${data.state} ${data.zipCode}`}
          />
          <Field
            label="Eligibility program"
            value={PROGRAM_LABELS[data.eligibilityProgram]}
          />
          <Field
            label="Submitted"
            value={`${data.createdAt.slice(0, 10)} ${data.createdAt.slice(11, 16)} UTC`}
          />
          <Field label="Application ID" value={data.id} />
        </dl>
      </div>
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="mt-4 animate-pulse">
      <div className="mb-6 h-8 w-48 rounded bg-slate-200" />
      <div className="h-80 rounded-lg border border-slate-200 bg-white" />
    </div>
  );
}
