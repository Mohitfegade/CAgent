'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  buildOnboardingChecklist,
  type OnboardingProgressSignals,
} from '@/lib/nav/checklist';
import { getNavStrings } from '@/lib/i18n/nav';
import { useTranslation } from '@/lib/i18n';

const DISMISS_STORAGE_KEY = 'gst_saathi_checklist_dismissed_v1';
const CHECKLIST_CHANGE_EVENT = 'gst-saathi-checklist-change';

function subscribeChecklist(callback: () => void): () => void {
  const onShow = () => {
    try {
      window.localStorage.removeItem(DISMISS_STORAGE_KEY);
    } catch {
      // Ignore
    }
    callback();
  };
  window.addEventListener('storage', callback);
  window.addEventListener(CHECKLIST_CHANGE_EVENT, callback);
  window.addEventListener('gst-saathi-show-checklist', onShow);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(CHECKLIST_CHANGE_EVENT, callback);
    window.removeEventListener('gst-saathi-show-checklist', onShow);
  };
}

function getDismissedSnapshot(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getDismissedServerSnapshot(): boolean {
  return false;
}

function setDismissedStorage(dismiss: boolean) {
  try {
    if (dismiss) {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(DISMISS_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  window.dispatchEvent(new CustomEvent(CHECKLIST_CHANGE_EVENT));
}

interface OnboardingChecklistCardProps {
  signals: OnboardingProgressSignals;
}

export function OnboardingChecklistCard({ signals }: OnboardingChecklistCardProps) {
  const { language } = useTranslation();
  const strings = getNavStrings(language);
  const dismissed = useSyncExternalStore(
    subscribeChecklist,
    getDismissedSnapshot,
    getDismissedServerSnapshot
  );

  const checklist = buildOnboardingChecklist(signals);

  if (dismissed) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setDismissedStorage(false)}
          className="min-h-12 px-4 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:border-accent transition-colors"
        >
          {strings.showChecklist} ({checklist.completedCount}/{checklist.totalCount})
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label={strings.checklistTitle}
      className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-ink">{strings.checklistTitle}</h2>
            <span className="rounded-full border border-line bg-background px-2.5 py-0.5 text-xs font-semibold text-ink">
              {checklist.completedCount}/{checklist.totalCount} {strings.checklistCompleted} ({checklist.percentComplete}%)
            </span>
          </div>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            {strings.checklistSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDismissedStorage(true)}
          className="self-start sm:self-auto min-h-12 px-3 py-2 rounded-lg border border-line bg-background text-xs font-medium text-muted hover:text-ink"
        >
          {strings.checklistDismiss}
        </button>
      </div>

      {/* Progress bar */}
      <div className="h-2 w-full rounded-full bg-line overflow-hidden" aria-hidden="true">
        <div
          className="h-full bg-accent transition-all"
          style={{ width: `${checklist.percentComplete}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {checklist.steps.map((step) => (
          <Link
            key={step.id}
            href={step.href}
            className={`rounded-lg border p-3 min-h-12 flex items-start gap-2.5 transition-colors ${
              step.completed
                ? 'border-line bg-background/70 text-muted'
                : 'border-line bg-background hover:border-accent text-ink'
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                step.completed
                  ? 'bg-success/15 text-success border border-success/30'
                  : 'bg-surface text-muted border border-line'
              }`}
            >
              {step.completed ? '✓' : step.order}
            </span>
            <div className="min-w-0">
              <div className={`text-xs font-semibold ${step.completed ? 'line-through' : 'text-ink'}`}>
                {step.title[language]}
              </div>
              <div className="text-[11px] text-muted mt-0.5 line-clamp-2">
                {step.description[language]}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
