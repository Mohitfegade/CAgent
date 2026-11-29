'use client';

import React from 'react';
import Link from 'next/link';
import type { NextActionItem } from '@/lib/nav/nextAction';
import { getNavStrings } from '@/lib/i18n/nav';
import { useTranslation } from '@/lib/i18n';

interface DoThisNextCardProps {
  actions: NextActionItem[];
}

export function DoThisNextCard({ actions }: DoThisNextCardProps) {
  const { language } = useTranslation();
  const strings = getNavStrings(language);
  const top3 = actions.slice(0, 3);

  return (
    <section
      aria-label={strings.doThisNextTitle}
      className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-ink">
            {strings.doThisNextTitle}
          </h2>
          <p className="text-xs sm:text-sm text-muted">
            {strings.doThisNextSubtitle}
          </p>
        </div>
      </div>

      {top3.length === 0 ? (
        <p className="text-sm text-muted py-2">{strings.doThisNextEmpty}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {top3.map((item, idx) => {
            const urgencyClass =
              item.urgency === 'critical'
                ? 'bg-destructive/10 text-destructive border-destructive/20'
                : item.urgency === 'high'
                  ? 'bg-warning/10 text-warning border-warning/20'
                  : 'bg-accent/10 text-accent border-accent/20';

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-line bg-background p-4 gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted truncate">
                      #{idx + 1} · {item.clientName}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${urgencyClass}`}
                    >
                      {item.dueLabel ?? item.urgency.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-ink">
                    {item.title[language]}
                  </div>
                  <p className="text-xs text-muted">{item.reason[language]}</p>
                </div>

                <Link
                  href={item.href}
                  className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-12"
                >
                  {item.ctaLabel[language]} →
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface OwnerPrimaryActionCardProps {
  action: NextActionItem;
}

export function OwnerPrimaryActionCard({ action }: OwnerPrimaryActionCardProps) {
  const { language } = useTranslation();
  const strings = getNavStrings(language);

  return (
    <section
      aria-label={strings.ownerNextTitle}
      className="rounded-xl border-2 border-accent/30 bg-surface p-5 sm:p-6 space-y-4"
    >
      <div className="space-y-1">
        <div className="text-xs font-bold uppercase tracking-wider text-accent">
          {strings.ownerNextTitle}
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-ink">
          {action.title[language]}
        </h2>
        <p className="text-sm sm:text-base text-muted">
          {action.reason[language]}
        </p>
      </div>

      <Link
        href={action.href}
        className="w-full sm:w-auto inline-flex items-center justify-center rounded-lg bg-accent px-6 py-3 text-base font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-12"
      >
        {action.ctaLabel[language]} →
      </Link>
    </section>
  );
}
