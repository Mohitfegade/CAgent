import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { listCasesQueue } from '@/lib/cases/queries';
import { CasesQueueList } from '@/components/cases/CasesQueueList';
import CasesQueueLoading from './loading';

export const metadata: Metadata = {
  title: 'Supplier Discrepancy Cases | GST Saathi',
  description:
    'Firm-wide supplier discrepancy and reconciliation dispute follow-up queue.',
};

async function CasesQueueContent() {
  await connection();
  await requireFirmRole('staff');

  const cases = await listCasesQueue();

  return <CasesQueueList cases={cases} isFirmQueue={true} />;
}

export default function CasesQueuePage() {
  return (
    <div className="space-y-6">
      <div className="border-b border-line pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Supplier Discrepancy Queue
        </h1>
        <p className="text-sm text-muted mt-1">
          Follow up on missing GSTR-2B invoices and tax mismatches across all clients. Deterministic drafts in English, Hindi, and Marathi.
        </p>
      </div>

      <Suspense fallback={<CasesQueueLoading />}>
        <CasesQueueContent />
      </Suspense>
    </div>
  );
}
