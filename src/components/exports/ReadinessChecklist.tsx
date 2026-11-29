'use client';

import React from 'react';
import Link from 'next/link';
import type { ReturnPeriodReadiness } from '@/lib/exports/types';

interface ReadinessChecklistProps {
  readiness: ReturnPeriodReadiness;
  isLoading?: boolean;
}

export function ReadinessChecklist({
  readiness,
  isLoading = false,
}: ReadinessChecklistProps) {
  const { checks, isReady } = readiness;

  const checkList = [
    {
      num: 1,
      check: checks.reconRun,
    },
    {
      num: 2,
      check: checks.decisions,
    },
    {
      num: 3,
      check: checks.cases,
    },
  ];

  return (
    <section
      aria-labelledby="readiness-checklist-heading"
      aria-busy={isLoading}
      className={`rounded-xl border border-line bg-surface/50 p-6 space-y-6 ${
        isLoading ? 'opacity-80' : ''
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3
            id="readiness-checklist-heading"
            className="text-lg font-semibold text-ink"
          >
            Pre-Filing Readiness Checklist
          </h3>
          <p className="mt-1 text-sm text-muted">
            Statutory prerequisites required before signing off on IMS classifications and return payloads.
          </p>
        </div>

        {/* Overall Status Badge */}
        <div className="flex items-center">
          {isReady ? (
            <span
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-line bg-surface text-sm font-semibold text-ink shadow-sm"
              role="status"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4 text-ink"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              <span>Ready for Approval & Export</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-line bg-surface text-sm font-semibold text-ink shadow-sm"
              role="status"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4 text-ink"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <span>Action required before export</span>
            </span>
          )}
        </div>
      </div>

      {/* Checklist Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {checkList.map(({ num, check }) => {
          const isPass = check.status === 'pass';

          return (
            <div
              key={check.id}
              className="flex flex-col justify-between rounded-lg border border-line bg-surface p-5 space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted">
                    Check {num}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                      isPass
                        ? 'border-line bg-surface/80 text-ink'
                        : 'border-line bg-surface/80 text-ink'
                    }`}
                  >
                    {isPass ? 'Passed' : 'Action required'}
                  </span>
                </div>

                <h4 className="text-base font-semibold text-ink">
                  {check.title}
                </h4>

                <p className="text-sm text-muted leading-relaxed">
                  {check.message}
                </p>
              </div>

              <div className="pt-2">
                <Link
                  href={check.actionUrl}
                  className="inline-flex items-center justify-center w-full min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:bg-surface/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {check.actionLabel} →
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
