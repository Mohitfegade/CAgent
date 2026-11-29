import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { listIntakeQueue } from './queries';
import { IntakeQueueList } from '@/components/intake/IntakeQueueList';
import IntakeQueueLoading from './loading';

export const metadata: Metadata = {
  title: 'Document & Voice Intake Queue | GST Saathi',
  description:
    'Intake verification queue for physical bill scans, mobile camera uploads, and client voice notes.',
};

async function IntakeQueueContent() {
  await connection();
  await requireFirmRole('intake');

  const items = await listIntakeQueue();

  return <IntakeQueueList items={items} />;
}

export default function IntakeQueuePage() {
  return (
    <div className="space-y-6">
      <div className="border-b border-line pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Document & Voice Intake Queue
        </h1>
        <p className="text-sm text-muted mt-1">
          Review paper bill scans, mobile camera receipts, and client voice notes. Voice notes are human reference notes and are never used for tax math.
        </p>
      </div>

      <Suspense fallback={<IntakeQueueLoading />}>
        <IntakeQueueContent />
      </Suspense>
    </div>
  );
}
