import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getBenchmarkDashboardData } from '@/lib/benchmark/queries';
import { BenchmarkDashboard } from '@/components/benchmark/BenchmarkDashboard';
import BenchmarkLoading from './loading';

export const metadata: Metadata = {
  title: 'Empirical Benchmarks | GST Saathi',
  description:
    'Empirical accuracy, silent-error rate, and reconciliation engine benchmarks.',
};

async function BenchmarkContent() {
  await connection();
  const session = await requireFirmRole('staff');
  const data = await getBenchmarkDashboardData(session.firm.id);

  return <BenchmarkDashboard data={data} />;
}

export default function BenchmarkPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<BenchmarkLoading />}>
        <BenchmarkContent />
      </Suspense>
    </div>
  );
}
