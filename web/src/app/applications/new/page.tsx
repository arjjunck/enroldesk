'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  api,
  ELIGIBILITY_PROGRAMS,
  PROGRAM_LABELS,
  type CreateApplicationInput,
} from '@/lib/api';

// Mirror of the server CreateApplicationDto validation rules. Client-side Zod
// gives instant feedback; the API re-validates (never trust the client), and
// any server 400 is surfaced too.
const schema = z.object({
  firstName: z.string().trim().min(1, 'Required').max(100),
  lastName: z.string().trim().min(1, 'Required').max(100),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Not a real date'),
  email: z
    .union([
      z.literal(''),
      z
        .string()
        .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email')
        .max(255),
    ])
    .optional(),
  phone: z.string().regex(/^\+1\d{10}$/, 'US number like +15125550123'),
  addressLine1: z.string().trim().min(1, 'Required').max(200),
  city: z.string().trim().min(1, 'Required').max(100),
  state: z.string().regex(/^[A-Z]{2}$/, 'Two-letter code like TX'),
  zipCode: z.string().regex(/^\d{5}(-\d{4})?$/, '12345 or 12345-6789'),
  eligibilityProgram: z.enum(ELIGIBILITY_PROGRAMS),
});

type FormValues = z.infer<typeof schema>;

const FIELDS: { name: keyof FormValues; label: string; placeholder?: string }[] =
  [
    { name: 'firstName', label: 'First name' },
    { name: 'lastName', label: 'Last name' },
    { name: 'dateOfBirth', label: 'Date of birth' },
    { name: 'email', label: 'Email (optional)' },
    { name: 'phone', label: 'Phone', placeholder: '+15125550123' },
    { name: 'addressLine1', label: 'Address' },
    { name: 'city', label: 'City' },
    { name: 'state', label: 'State', placeholder: 'TX' },
    { name: 'zipCode', label: 'ZIP code', placeholder: '78701' },
  ];

export default function NewApplicationPage() {
  const router = useRouter();
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { eligibilityProgram: 'snap' },
  });

  async function onSubmit(values: FormValues) {
    setServerErrors([]);
    const body: CreateApplicationInput = {
      ...values,
      email: values.email ? values.email : undefined,
    };

    const { data, error } = await api.POST('/applications', { body });

    if (error || !data) {
      // Nest returns { message: string | string[] } on a 400.
      const message = (error as { message?: string | string[] } | undefined)
        ?.message;
      setServerErrors(
        Array.isArray(message)
          ? message
          : [message ?? 'Something went wrong. Please try again.'],
      );
      return;
    }

    router.push(`/applications/${data.id}`);
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        New application
      </h1>

      {serverErrors.length > 0 && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-medium">The server rejected this application:</p>
          <ul className="mt-1 list-inside list-disc">
            {serverErrors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
      >
        {FIELDS.map((f) => (
          <div key={f.name}>
            <label
              htmlFor={f.name}
              className="block text-sm font-medium text-slate-700"
            >
              {f.label}
            </label>
            <input
              id={f.name}
              type={f.name === 'dateOfBirth' ? 'date' : 'text'}
              placeholder={f.placeholder}
              aria-invalid={errors[f.name] ? 'true' : undefined}
              {...register(f.name)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            />
            {errors[f.name] && (
              <p className="mt-1 text-sm text-red-600">
                {errors[f.name]?.message}
              </p>
            )}
          </div>
        ))}

        <div>
          <label
            htmlFor="eligibilityProgram"
            className="block text-sm font-medium text-slate-700"
          >
            Eligibility program
          </label>
          <select
            id="eligibilityProgram"
            {...register('eligibilityProgram')}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
          >
            {ELIGIBILITY_PROGRAMS.map((p) => (
              <option key={p} value={p}>
                {PROGRAM_LABELS[p]}
              </option>
            ))}
          </select>
          {errors.eligibilityProgram && (
            <p className="mt-1 text-sm text-red-600">
              {errors.eligibilityProgram.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Submitting…' : 'Submit application'}
        </button>
      </form>
    </div>
  );
}
