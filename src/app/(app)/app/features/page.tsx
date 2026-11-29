import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getAccountantShellContext } from '@/lib/nav/queries';
import type { FeatureRole } from '@/lib/nav/registry';
import { AllFeaturesClient } from '@/components/nav/AllFeaturesClient';

export const instant = false;

export const metadata: Metadata = {
  title: 'All Features | GST Saathi',
  description: 'Complete workflow directory for GST Saathi.',
};

export default async function AllFeaturesPage() {
  await connection();
  const session = await requireFirmRole('intake');
  const shellContext = await getAccountantShellContext(session.firm.id);
  const role: FeatureRole = session.firm.role;

  return (
    <AllFeaturesClient
      role={role}
      primaryClientId={shellContext.primaryClientId}
    />
  );
}
