import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { checkIsPlatformAdmin, requireFirmRole } from '@/lib/auth/roles';
import { FEATURE_REGISTRY, type FeatureRole } from '@/lib/nav/registry';
import { getAccountantShellContext } from '@/lib/nav/queries';
import { FeatureDetailClient } from '@/components/nav/FeatureDetailClient';

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const feature = FEATURE_REGISTRY.find((f) => f.id === id);
  return {
    title: feature ? `${feature.labels.en} | GST Saathi` : 'Feature Guide | GST Saathi',
  };
}

export default async function FeatureDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ from?: string; step?: string }>;
}) {
  await connection();
  const { id } = await params;
  const search = searchParams ? await searchParams : {};
  const session = await requireFirmRole('intake');
  let isPlatformAdmin = false;
  try {
    isPlatformAdmin = await checkIsPlatformAdmin(session.user.id);
  } catch {
    isPlatformAdmin = false;
  }
  const role: FeatureRole = isPlatformAdmin ? 'admin' : session.firm.role;

  const feature = FEATURE_REGISTRY.find(
    (f) => f.id === id && f.status !== 'hidden' && f.rolesAllowed.includes(role)
  );
  if (!feature) {
    notFound();
  }

  const shellContext = await getAccountantShellContext(session.firm.id);

  return (
    <FeatureDetailClient
      feature={feature}
      role={role}
      primaryClientId={shellContext.primaryClientId}
      fromTour={search.from === 'tour'}
      stepId={search.step}
    />
  );
}
