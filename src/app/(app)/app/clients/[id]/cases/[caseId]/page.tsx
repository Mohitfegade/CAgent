import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getCaseDetail } from '@/lib/cases/queries';
import { CaseDetailView } from '@/components/cases/CaseDetailView';
import CaseDetailLoading from './loading';

export const metadata: Metadata = {
  title: 'Case Discrepancy Detail | GST Saathi',
  description:
    'Supplier case discrepancies, deterministic vernacular reminders, and immutable audit trace.',
};

async function CaseDetailContent({
  params,
}: {
  params: Promise<{ id: string; caseId: string }>;
}) {
  await connection();
  await requireFirmRole('staff');
  const { id: clientId, caseId } = await params;

  const detail = await getCaseDetail(clientId, caseId);
  if (!detail) {
    notFound();
  }

  return <CaseDetailView data={detail} clientId={clientId} />;
}

export default function CaseDetailPage({
  params,
}: {
  params: Promise<{ id: string; caseId: string }>;
}) {
  return (
    <Suspense fallback={<CaseDetailLoading />}>
      <CaseDetailContent params={params} />
    </Suspense>
  );
}
