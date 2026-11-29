'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  groupedByWorkflow,
  resolveFeatureRoute,
  type FeatureRegistryEntry,
  type FeatureRole,
} from '@/lib/nav/registry';
import { getNavStrings } from '@/lib/i18n/nav';
import { useTranslation } from '@/lib/i18n';
import { NavIcon } from './NavIcon';

interface AllFeaturesClientProps {
  role: FeatureRole;
  primaryClientId: string | null;
}

export function AllFeaturesClient({ role, primaryClientId }: AllFeaturesClientProps) {
  const { language } = useTranslation();
  const strings = getNavStrings(language);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const groups = groupedByWorkflow(role);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">
          {strings.allFeaturesTitle}
        </h1>
        <p className="text-sm sm:text-base text-muted">
          {strings.allFeaturesSubtitle}
        </p>
      </header>

      <div className="space-y-8">
        {groups.map((grp) => (
          <section key={grp.group} className="space-y-3" aria-label={grp.labels[language]}>
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted border-b border-line pb-2">
              {grp.labels[language]}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {grp.items.map((item: FeatureRegistryEntry) => {
                const href = resolveFeatureRoute(item, primaryClientId);
                const isExpanded = expandedId === item.id;
                const statusBadgeClass =
                  item.status === 'live'
                    ? 'bg-success/10 text-success border-success/20'
                    : 'bg-warning/10 text-warning border-warning/20';

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-line bg-surface p-4 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
                            <NavIcon name={item.icon} className="w-5 h-5" />
                          </span>
                          <h3 className="text-base font-semibold text-ink truncate">
                            {item.labels[language]}
                          </h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${statusBadgeClass}`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <p className="text-sm text-muted">{item.whatItDoes[language]}</p>

                      {isExpanded && (
                        <div className="rounded-lg border border-line bg-background p-3 space-y-2 text-xs text-ink">
                          <div>
                            <span className="font-semibold text-muted">{strings.whenToUseLabel}: </span>
                            {item.whenToUse[language]}
                          </div>
                          {item.prerequisites.length > 0 && (
                            <div>
                              <span className="font-semibold text-muted">{strings.prerequisitesLabel}: </span>
                              {item.prerequisites.map((p) => p.label[language]).join(' · ')}
                            </div>
                          )}
                          {item.requiresClientContext && !primaryClientId && (
                            <div className="text-muted italic">{strings.selectClientHint}</div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={href}
                        className="flex-1 min-h-12 inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors"
                      >
                        {strings.openFeature} →
                      </Link>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        aria-expanded={isExpanded}
                        className="min-h-12 px-3 rounded-lg border border-line bg-background text-xs font-semibold text-ink hover:border-accent transition-colors"
                      >
                        {strings.howItWorks}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
