import React from 'react';
import Link from 'next/link';
import {
  FEATURE_REGISTRY,
  prerequisitesMet,
  type ClientPrerequisiteContext,
} from '@/lib/nav/registry';
import type { SupportedLanguage } from '@/lib/i18n/types';
import { NavIcon } from './NavIcon';

interface ContextualEmptyStateProps {
  featureId: string;
  clientId?: string;
  clientContext?: ClientPrerequisiteContext;
  lang?: SupportedLanguage;
  fallbackCtaLabel?: string;
  fallbackCtaHref?: string;
}

/**
 * Reusable contextual empty state powered by the Feature Registry.
 * Explains what the screen does, highlights unmet prerequisites, and links straight to the prerequisite.
 */
export function ContextualEmptyState({
  featureId,
  clientId,
  clientContext = {},
  lang = 'en',
  fallbackCtaLabel,
  fallbackCtaHref,
}: ContextualEmptyStateProps) {
  const feature = FEATURE_REGISTRY.find((f) => f.id === featureId);
  if (!feature) return null;

  const { met, missing } = prerequisitesMet(featureId, {
    hasClient: Boolean(clientId) || clientContext.hasClient,
    ...clientContext,
  });

  const primaryMissing = missing[0];
  const rawTarget = primaryMissing
    ? primaryMissing.targetRoute
    : fallbackCtaHref ?? feature.route;
  const resolvedHref = clientId
    ? rawTarget.replace('[id]', encodeURIComponent(clientId))
    : rawTarget.includes('[id]')
      ? '/app/clients'
      : rawTarget;

  const ctaLabel = primaryMissing
    ? primaryMissing.label[lang]
    : fallbackCtaLabel ?? feature.labels[lang];

  return (
    <div
      className="rounded-xl border border-line bg-surface p-6 sm:p-8 text-center space-y-4"
      role="region"
      aria-label={feature.labels[lang]}
    >
      <div className="mx-auto w-12 h-12 rounded-full bg-accent/10 text-accent flex items-center justify-center">
        <NavIcon name={feature.icon} className="w-6 h-6" />
      </div>

      <div className="max-w-lg mx-auto space-y-1.5">
        <h3 className="text-lg font-semibold text-ink">
          {feature.labels[lang]}
        </h3>
        <p className="text-sm text-muted">
          {feature.whatItDoes[lang]}
        </p>
        <p className="text-xs text-muted">
          {feature.whenToUse[lang]}
        </p>
      </div>

      {!met && missing.length > 0 ? (
        <div className="max-w-md mx-auto rounded-lg border border-warning/30 bg-warning/10 p-3 text-left text-xs text-ink space-y-1">
          <div className="font-semibold">
            {lang === 'hi' ? 'पहले यह पूरा करें:' : lang === 'mr' ? 'प्रथम हे पूर्ण करा:' : 'Prerequisite needed first:'}
          </div>
          <ul className="list-disc pl-4 space-y-0.5">
            {missing.map((m) => (
              <li key={m.id}>{m.label[lang]}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="pt-1 flex justify-center">
        <Link
          href={resolvedHref}
          className="inline-flex items-center justify-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-12 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {ctaLabel} →
        </Link>
      </div>
    </div>
  );
}
