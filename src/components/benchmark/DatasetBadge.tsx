import React from 'react';
import type { BenchmarkDatasetKind } from '@/lib/domain/benchmark';

interface DatasetBadgeProps {
  kind: BenchmarkDatasetKind | string;
  className?: string;
}

export function DatasetBadge({ kind, className = '' }: DatasetBadgeProps) {
  const isRealMasked = kind === 'real_masked';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
        isRealMasked
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
          : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-300 dark:border-blue-800'
      } ${className}`}
      data-testid="dataset-badge"
    >
      {isRealMasked ? 'real masked' : 'synthetic'}
    </span>
  );
}
