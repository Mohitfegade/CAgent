'use client';

import React from 'react';
import Link from 'next/link';
import {
  FEATURE_REGISTRY,
  WORKFLOW_GROUP_LABELS,
  resolveFeatureRoute,
  type FeatureRegistryEntry,
  type FeatureRole,
} from '@/lib/nav/registry';
import { getTourStrings } from '@/lib/i18n/tour';
import { useTranslation } from '@/lib/i18n';
import { NavIcon } from '@/components/nav/NavIcon';

interface FeatureDetailClientProps {
  feature: FeatureRegistryEntry;
  role: FeatureRole;
  primaryClientId: string | null;
  fromTour: boolean;
  stepId?: string;
}

export function FeatureDetailClient({
  feature,
  role,
  primaryClientId,
  fromTour,
  stepId,
}: FeatureDetailClientProps) {
  const { language } = useTranslation();
  const strings = getTourStrings(language);

  const liveHref = resolveFeatureRoute(feature, primaryClientId);
  const backToTourHref =
    role === 'owner'
      ? `/portal?resumeTour=${encodeURIComponent(stepId ?? feature.id)}`
      : role === 'intake'
        ? `/app/intake?resumeTour=${encodeURIComponent(stepId ?? feature.id)}`
        : `/app?resumeTour=${encodeURIComponent(stepId ?? feature.id)}`;

  const related = feature.detail.relatedFeatureIds
    .map((id) => FEATURE_REGISTRY.find((f) => f.id === id))
    .filter((f): f is FeatureRegistryEntry => f !== undefined && f.rolesAllowed.includes(role));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {fromTour ? (
          <Link
            href={backToTourHref}
            className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:border-accent inline-flex items-center"
          >
            ← {strings.backToTour}
          </Link>
        ) : (
          <Link
            href="/app/features"
            className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:border-accent inline-flex items-center"
          >
            ← All Features
          </Link>
        )}

        <Link
          href={liveHref}
          className="min-h-12 px-5 rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover inline-flex items-center"
        >
          {strings.openLiveFeature} →
        </Link>
      </div>

      <header className="rounded-xl border border-line bg-surface p-6 space-y-3">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0">
            <NavIcon name={feature.icon} className="w-6 h-6" />
          </span>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-muted">
              {WORKFLOW_GROUP_LABELS[feature.workflowGroup][language]}
            </div>
            <h1 className="text-2xl font-bold text-ink">{feature.labels[language]}</h1>
          </div>
        </div>
        <p className="text-base text-muted">{feature.tourSummary[language]}</p>
      </header>

      <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
            {strings.whatItDoes}
          </h2>
          <p className="text-sm sm:text-base text-ink mt-1">{feature.whatItDoes[language]}</p>
        </div>

        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
            {strings.whenToUse}
          </h2>
          <p className="text-sm sm:text-base text-ink mt-1">{feature.whenToUse[language]}</p>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-6 space-y-3">
        <h2 className="text-base font-bold text-ink">{strings.stepByStep}</h2>
        <ol className="list-decimal pl-5 space-y-2 text-sm sm:text-base text-ink">
          {feature.detail.stepByStep[language].map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="rounded-xl border border-warning/30 bg-warning/10 p-5 space-y-1.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
          {strings.willNotDo}
        </h2>
        <p className="text-sm text-ink">{feature.detail.willNotDo[language]}</p>
      </section>

      {related.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted">
            {strings.relatedFeatures}
          </h2>
          <div className="flex flex-wrap gap-2">
            {related.map((rel) => (
              <Link
                key={rel.id}
                href={`/app/features/${encodeURIComponent(rel.id)}${fromTour ? '?from=tour' : ''}`}
                className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:border-accent inline-flex items-center"
              >
                {rel.labels[language]}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
