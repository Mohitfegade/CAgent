'use client';

import React from 'react';
import type { SalesImportError } from '@/lib/sales/import-csv';

interface SalesErrorListProps {
  errors: SalesImportError[];
}

export function SalesErrorList({ errors }: SalesErrorListProps) {
  if (errors.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-label="CSV validation errors"
      className="rounded-lg border border-line bg-surface p-4 space-y-3"
    >
      <div className="flex items-center justify-between border-b border-line pb-2">
        <h4 className="text-sm font-semibold text-ink">
          Validation Issues ({errors.length})
        </h4>
        <span className="text-xs text-muted">
          Fix the issues in your file or adjust the column mapping.
        </span>
      </div>

      <ul className="space-y-2 max-h-60 overflow-y-auto pr-2 text-xs">
        {errors.map((err, idx) => (
          <li
            key={`${err.row}-${err.field ?? 'general'}-${idx}`}
            className="flex flex-col sm:flex-row sm:items-center gap-1.5 p-2 rounded border border-line bg-background"
          >
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-[11px] font-medium bg-surface text-ink border border-line">
                Row {err.row}
              </span>
              {err.field && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase font-mono tracking-wider text-muted bg-surface border border-line">
                  {err.field}
                </span>
              )}
            </div>
            <span className="text-ink flex-1">{err.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
