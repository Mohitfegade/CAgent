'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  FEATURE_REGISTRY,
  resolveFeatureRoute,
  type FeatureRegistryEntry,
  type FeatureRole,
} from '@/lib/nav/registry';
import {
  buildTourStopsForRole,
  cancelSkip,
  closeDetailDrawer,
  confirmSkip,
  createTourState,
  getCurrentStop,
  nextStop,
  openDetailDrawer,
  prevStop,
  requestSkip,
  skipToFeature,
  type TourMachineState,
  type TourMode,
  type TourProgressRecord,
} from '@/lib/tour/machine';
import { saveTourProgressAction } from '@/lib/tour/actions';
import { getTourStrings } from '@/lib/i18n/tour';
import { WORKFLOW_GROUP_LABELS } from '@/lib/nav/registry';
import type { SupportedLanguage } from '@/lib/i18n/types';
import { NavIcon } from '@/components/nav/NavIcon';

interface AnchorRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface InteractiveAppTourProps {
  role: FeatureRole;
  lang: SupportedLanguage;
  primaryClientId: string | null;
  initialProgress: TourProgressRecord;
  externalTrigger?: { mode: TourMode; stepId?: string; nonce: number } | null;
  hasEmptyData?: boolean;
}

export function InteractiveAppTour({
  role,
  lang,
  primaryClientId,
  initialProgress,
  externalTrigger,
  hasEmptyData = false,
}: InteractiveAppTourProps) {
  const router = useRouter();
  const strings = getTourStrings(lang);

  const [tourActive, setTourActive] = useState<boolean>(() => Boolean(externalTrigger));
  const [firstLoginPrompt, setFirstLoginPrompt] = useState<boolean>(
    () => !externalTrigger && initialProgress.status === 'not_started' && !initialProgress.remindAfter
  );
  const [state, setState] = useState<TourMachineState>(() =>
    createTourState({
      role,
      mode: externalTrigger?.mode ?? 'full',
      initialStepId:
        externalTrigger?.stepId ??
        (externalTrigger?.mode === 'whats_new' ? null : initialProgress.lastStepId),
      status: externalTrigger ? 'in_progress' : initialProgress.status,
      registryVersionSeen:
        externalTrigger?.mode === 'whats_new'
          ? initialProgress.registryVersionSeen ?? '2026.11.29.1'
          : initialProgress.registryVersionSeen,
    })
  );
  const [liveRegistryVersionSeen, setLiveRegistryVersionSeen] = useState<string | null>(
    initialProgress.registryVersionSeen
  );
  const [liveLastStepId, setLiveLastStepId] = useState<string | null>(
    initialProgress.lastStepId
  );
  const [liveStatus, setLiveStatus] = useState<TourProgressRecord['status']>(
    initialProgress.status
  );
  const [anchorRect, setAnchorRect] = useState<AnchorRect | null>(null);
  const [skipBannerVisible, setSkipBannerVisible] = useState<boolean>(false);

  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const closeDetailBtnRef = useRef<HTMLButtonElement>(null);
  const lastExternalNonce = useRef<number>(externalTrigger?.nonce ?? 0);

  const currentStop = getCurrentStop(state);

  const persistProgress = useCallback(
    async (nextState: TourMachineState) => {
      const stop = getCurrentStop(nextState);
      const nextStepId = stop?.id ?? null;
      setLiveStatus(nextState.status);
      setLiveLastStepId(nextStepId);
      if (nextState.status === 'completed') {
        setLiveRegistryVersionSeen(nextState.registryVersion);
      }
      await saveTourProgressAction({
        role,
        status: nextState.status,
        lastStepId: nextStepId,
        registryVersionSeen:
          nextState.status === 'completed' ? nextState.registryVersion : undefined,
      });
    },
    [role]
  );

  // Handle URL parameters (?resumeTour=<stepId>, ?demoTour=mid|whats_new|fresh) and expired remindAfter on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const resumeStep = params.get('resumeTour');
    const demoPreset = params.get('demoTour');
    const remindExpired =
      initialProgress.status === 'not_started' &&
      Boolean(initialProgress.remindAfter) &&
      Date.parse(initialProgress.remindAfter!) <= Date.now();

    if (!resumeStep && !demoPreset && !remindExpired) return;

    const rafId = requestAnimationFrame(() => {
      if (demoPreset === 'whats_new') {
        const next = createTourState({
          role,
          mode: 'whats_new',
          registryVersionSeen: '2026.11.29.1',
          status: 'in_progress',
        });
        setState(next);
        setFirstLoginPrompt(false);
        setSkipBannerVisible(false);
        setTourActive(next.stops.length > 0);
        return;
      }

      if (demoPreset === 'mid') {
        const midStep =
          role === 'owner'
            ? 'portal-bills'
            : role === 'intake'
              ? 'intake-queue'
              : 'bill-review';
        const next = createTourState({
          role,
          mode: 'full',
          initialStepId: midStep,
          registryVersionSeen: '2026.11.29.1',
          status: 'in_progress',
        });
        setState(next);
        setFirstLoginPrompt(false);
        setSkipBannerVisible(false);
        setTourActive(next.stops.length > 0);
        return;
      }

      if (demoPreset === 'fresh') {
        setTourActive(false);
        setFirstLoginPrompt(true);
        return;
      }

      if (resumeStep) {
        const next = createTourState({
          role,
          mode: 'full',
          initialStepId: resumeStep,
          registryVersionSeen: liveRegistryVersionSeen,
          status: 'in_progress',
        });
        setState(next);
        setFirstLoginPrompt(false);
        setSkipBannerVisible(false);
        setTourActive(next.stops.length > 0);
        return;
      }

      if (remindExpired) {
        setFirstLoginPrompt(true);
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [role, initialProgress.status, initialProgress.remindAfter, liveRegistryVersionSeen]);

  // Open tour when triggered externally from Help menu
  useEffect(() => {
    if (!externalTrigger || externalTrigger.nonce === lastExternalNonce.current) return;
    lastExternalNonce.current = externalTrigger.nonce;

    const rafId = requestAnimationFrame(() => {
      const next = createTourState({
        role,
        mode: externalTrigger.mode,
        registryVersionSeen:
          externalTrigger.mode === 'whats_new'
            ? liveRegistryVersionSeen ?? '2026.11.29.1'
            : liveRegistryVersionSeen,
        initialStepId:
          externalTrigger.stepId ??
          (externalTrigger.mode === 'full' && liveStatus !== 'completed'
            ? liveLastStepId
            : null),
        status: 'in_progress',
      });
      setState(next);
      setFirstLoginPrompt(false);
      setSkipBannerVisible(false);
      setTourActive(next.stops.length > 0);
    });

    return () => cancelAnimationFrame(rafId);
  }, [externalTrigger, role, liveLastStepId, liveRegistryVersionSeen, liveStatus]);

  // Measure visible target [data-tour-id] element for desktop spotlight overlay
  useEffect(() => {
    if (!tourActive || !currentStop) return;

    const measure = () => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-tour-id="${currentStop.anchorId}"]`)
      );
      const visibleEl = candidates.find((candidate) => {
        const r = candidate.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const el = visibleEl ?? candidates[0] ?? null;

      if (!el) {
        console.warn(`[InteractiveAppTour] Missing anchor for stop "${currentStop.id}": [data-tour-id="${currentStop.anchorId}"]`);
        setAnchorRect(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setAnchorRect(null);
        return;
      }
      setAnchorRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    };

    const rafId = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [tourActive, currentStop]);

  // Manage initial focus on stop or detail drawer
  useEffect(() => {
    if (!tourActive) return;
    const timer = setTimeout(() => {
      if (state.detailOpen) {
        closeDetailBtnRef.current?.focus();
      } else {
        nextBtnRef.current?.focus();
      }
    }, 30);
    return () => clearTimeout(timer);
  }, [tourActive, state.currentIndex, state.detailOpen]);

  const handleNext = useCallback(() => {
    const updated = nextStop(state);
    setState(updated);
    void persistProgress(updated);
    if (updated.status === 'completed') {
      setTourActive(false);
    }
  }, [state, persistProgress]);

  const handleBack = useCallback(() => {
    const updated = prevStop(state);
    setState(updated);
    void persistProgress(updated);
  }, [state, persistProgress]);

  const handleSkipRequest = useCallback(() => {
    setState((prev) => requestSkip(prev));
  }, []);

  const handleSkipConfirm = useCallback(() => {
    const updated = confirmSkip(state);
    setState(updated);
    setTourActive(false);
    setFirstLoginPrompt(false);
    setSkipBannerVisible(true);
    void persistProgress(updated);
  }, [state, persistProgress]);

  const handleSkipCancel = useCallback(() => {
    setState((prev) => cancelSkip(prev));
  }, []);

  // Global keyboard shortcuts while tour is active: Right/Left arrows + Esc
  useEffect(() => {
    if (!tourActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (state.detailOpen) {
          setState((prev) => closeDetailDrawer(prev));
        } else if (state.confirmingSkip) {
          handleSkipCancel();
        } else {
          handleSkipRequest();
        }
        return;
      }
      if (state.detailOpen || state.confirmingSkip) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourActive, state.detailOpen, state.confirmingSkip, handleNext, handleBack, handleSkipRequest, handleSkipCancel]);

  const handleStartFirstLogin = () => {
    const started = createTourState({
      role,
      mode: 'full',
      status: 'in_progress',
      registryVersionSeen: initialProgress.registryVersionSeen,
    });
    setState(started);
    setFirstLoginPrompt(false);
    setTourActive(true);
    void persistProgress(started);
  };

  const handleRemindLater = () => {
    setFirstLoginPrompt(false);
    void saveTourProgressAction({
      role,
      status: 'not_started',
      lastStepId: null,
      remindLaterMinutes: 60 * 24,
    });
  };

  const relatedItems: FeatureRegistryEntry[] = (currentStop?.detail.relatedFeatureIds ?? [])
    .map((id) => FEATURE_REGISTRY.find((f) => f.id === id))
    .filter((f): f is FeatureRegistryEntry => f !== undefined && f.rolesAllowed.includes(role));

  const totalStops = state.stops.length;
  const progressPct = totalStops > 0 ? Math.round(((state.currentIndex + 1) / totalStops) * 100) : 100;
  const isLastStop = state.currentIndex + 1 >= totalStops;

  // Desktop popover position near anchored spotlight (or centered fallback)
  const desktopPopoverStyle: React.CSSProperties | undefined = anchorRect
    ? {
        top: Math.min(Math.max(16, anchorRect.top), typeof window !== 'undefined' ? Math.max(16, window.innerHeight - 380) : 300),
        left: Math.min(anchorRect.left + anchorRect.width + 16, typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 440) : 320),
      }
    : undefined;

  return (
    <>
      {/* Accessible Live Region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {tourActive && currentStop
          ? `${strings.featureProgress
              .replace('{current}', String(state.currentIndex + 1))
              .replace('{total}', String(totalStops))}: ${currentStop.labels[lang]}. ${currentStop.tourSummary[lang]}`
          : ''}
      </div>

      {/* First-login welcome prompt with Remind me later */}
      {firstLoginPrompt && !tourActive && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={strings.firstLoginTitle}
          className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-xl border-2 border-accent bg-background p-4 shadow-xl space-y-3"
        >
          <div className="space-y-1">
            <h2 className="text-base font-bold text-ink">{strings.firstLoginTitle}</h2>
            <p className="text-sm text-muted">{strings.firstLoginSubtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleStartFirstLogin}
              className="flex-1 min-h-12 px-4 rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors"
            >
              {strings.startTourNow}
            </button>
            <button
              type="button"
              onClick={handleRemindLater}
              className="min-h-12 px-3 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:bg-background"
            >
              {strings.remindMeLater}
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking replay toast after skipping */}
      {skipBannerVisible && (
        <div
          role="status"
          className="fixed bottom-20 left-4 right-4 md:left-auto md:right-6 md:bottom-6 z-40 max-w-md rounded-xl border border-line bg-surface p-3.5 shadow-lg flex items-center justify-between gap-3"
        >
          <p className="text-xs sm:text-sm text-ink">{strings.skipReplayHint}</p>
          <button
            type="button"
            onClick={() => setSkipBannerVisible(false)}
            className="min-h-12 px-3 rounded-lg border border-line bg-background text-xs font-semibold text-ink shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* Active Tour Overlay */}
      {tourActive && currentStop && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label={currentStop.labels[lang]}
        >
          {/* Dimmed backdrop */}
          <div
            className="absolute inset-0 bg-ink/45 motion-reduce:transition-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleSkipRequest();
            }}
          />

          {/* Desktop Spotlight Highlight Box */}
          {anchorRect && (
            <div
              aria-hidden="true"
              className="hidden md:block fixed rounded-xl ring-4 ring-accent bg-background/10 pointer-events-none motion-reduce:transition-none transition-all duration-200"
              style={{
                top: anchorRect.top - 4,
                left: anchorRect.left - 4,
                width: anchorRect.width + 8,
                height: anchorRect.height + 8,
              }}
            />
          )}

          {/* Tour Card: Mobile Bottom Sheet (< 768px) / Desktop Popover (>= 768px) */}
          {!state.detailOpen && (
            <div
              style={desktopPopoverStyle}
              className={`fixed inset-x-0 bottom-0 md:inset-x-auto md:bottom-auto ${
                anchorRect
                  ? ''
                  : 'md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2'
              } w-full md:w-[420px] max-h-[85vh] overflow-y-auto rounded-t-2xl md:rounded-xl border border-line bg-background p-5 shadow-2xl space-y-4`}
            >
              {/* Header: Feature X of Y + Workflow Chip + Progress Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
                  <span>
                    {strings.featureProgress
                      .replace('{current}', String(state.currentIndex + 1))
                      .replace('{total}', String(totalStops))}
                  </span>
                  <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-ink">
                    {WORKFLOW_GROUP_LABELS[currentStop.workflowGroup][lang]}
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-line overflow-hidden" aria-hidden="true">
                  <div
                    className="h-full bg-accent motion-reduce:transition-none transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Stop Title & 1-2 Sentence Plain-Language Summary */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
                    <NavIcon name={currentStop.icon} className="w-4 h-4" />
                  </span>
                  <h3 className="text-lg font-bold text-ink">
                    {currentStop.labels[lang]}
                  </h3>
                </div>
                <p className="text-sm text-muted leading-relaxed">
                  {currentStop.tourSummary[lang]}
                </p>
              </div>

              {/* Lane F: Sample Data Preview when real screen is empty / missing prerequisites */}
              {(hasEmptyData || currentStop.requiresClientContext) &&
                currentStop.detail.samplePreviewTitle && (
                  <div className="rounded-lg border border-line bg-surface p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">
                        {currentStop.detail.samplePreviewTitle[lang]}
                      </span>
                      <span className="shrink-0 rounded-full bg-warning/15 text-warning border border-warning/25 px-2 py-0.5 text-[11px] font-semibold">
                        {strings.sampleDataBadge}
                      </span>
                    </div>
                    {currentStop.detail.samplePreviewMetrics && (
                      <div className="flex flex-wrap gap-1.5">
                        {currentStop.detail.samplePreviewMetrics.map((m) => (
                          <span
                            key={m}
                            className="rounded border border-line bg-background px-2 py-0.5 text-[11px] text-muted"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-muted">{strings.sampleDataHint}</p>
                  </div>
                )}

              {/* Light Skip Confirmation */}
              {state.confirmingSkip ? (
                <div className="rounded-lg border border-warning/30 bg-warning/10 p-3.5 space-y-3">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-ink">{strings.confirmSkipTitle}</div>
                    <p className="text-xs text-muted">{strings.confirmSkipBody}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSkipConfirm}
                      className="min-h-12 px-4 rounded-lg bg-destructive text-on-accent text-xs font-semibold"
                    >
                      {strings.confirmSkipYes}
                    </button>
                    <button
                      type="button"
                      onClick={handleSkipCancel}
                      className="min-h-12 px-4 rounded-lg border border-line bg-background text-xs font-semibold text-ink"
                    >
                      {strings.confirmSkipCancel}
                    </button>
                  </div>
                </div>
              ) : (
                /* Required 5 Controls: Next feature, Back, Skip tour, Read in detail, Take me there */
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleBack}
                      disabled={state.currentIndex === 0}
                      className="min-h-12 px-3 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:bg-background disabled:opacity-40"
                    >
                      ← {strings.back}
                    </button>
                    <button
                      ref={nextBtnRef}
                      type="button"
                      onClick={handleNext}
                      className="min-h-12 px-3 rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover"
                    >
                      {isLastStop ? strings.finishTour : strings.nextFeature} →
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setState((prev) => openDetailDrawer(prev))}
                      className="min-h-12 px-2 rounded-lg border border-line bg-background text-xs font-semibold text-ink hover:border-accent"
                    >
                      {strings.readInDetail}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = resolveFeatureRoute(currentStop, primaryClientId);
                        void persistProgress(state);
                        setTourActive(false);
                        router.push(target);
                      }}
                      className="min-h-12 px-2 rounded-lg border border-line bg-background text-xs font-semibold text-accent hover:border-accent"
                    >
                      {strings.takeMeThere}
                    </button>
                    <button
                      type="button"
                      onClick={handleSkipRequest}
                      className="min-h-12 px-2 rounded-lg border border-line bg-background text-xs font-medium text-muted hover:text-ink"
                    >
                      {strings.skipTour}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Lane D: "Read in detail" Side Drawer (Full screen on mobile) */}
          {state.detailOpen && (
            <div className="fixed inset-y-0 right-0 w-full md:max-w-lg bg-background border-l border-line p-5 sm:p-6 overflow-y-auto flex flex-col justify-between gap-6 shadow-2xl">
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                  <button
                    ref={closeDetailBtnRef}
                    type="button"
                    onClick={() => setState((prev) => closeDetailDrawer(prev))}
                    className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-semibold text-ink hover:border-accent"
                  >
                    ← {strings.backToTour}
                  </button>
                  <Link
                    href={`/app/features/${encodeURIComponent(currentStop.id)}?from=tour&step=${encodeURIComponent(currentStop.id)}`}
                    onClick={() => {
                      void persistProgress(state);
                      setTourActive(false);
                    }}
                    className="min-h-12 px-3 inline-flex items-center rounded-lg text-xs font-medium text-accent hover:underline"
                  >
                    Permalink ↗
                  </Link>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {WORKFLOW_GROUP_LABELS[currentStop.workflowGroup][lang]}
                  </div>
                  <h2 className="text-xl font-bold text-ink">{currentStop.labels[lang]}</h2>
                </div>

                <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
                  <div>
                    <div className="text-xs font-bold uppercase text-muted">{strings.whatItDoes}</div>
                    <p className="text-sm text-ink mt-0.5">{currentStop.whatItDoes[lang]}</p>
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase text-muted">{strings.whenToUse}</div>
                    <p className="text-sm text-ink mt-0.5">{currentStop.whenToUse[lang]}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-ink">{strings.stepByStep}</h3>
                  <ol className="list-decimal pl-5 space-y-1.5 text-sm text-ink">
                    {currentStop.detail.stepByStep[lang].map((stepText, idx) => (
                      <li key={idx}>{stepText}</li>
                    ))}
                  </ol>
                </div>

                <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 space-y-1">
                  <div className="text-xs font-bold uppercase text-ink">{strings.willNotDo}</div>
                  <p className="text-sm text-ink">{currentStop.detail.willNotDo[lang]}</p>
                </div>

                {relatedItems.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase text-muted">{strings.relatedFeatures}</div>
                    <div className="flex flex-wrap gap-2">
                      {relatedItems.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => {
                            const updated = closeDetailDrawer(skipToFeature(state, rel.id));
                            setState(updated);
                            void persistProgress(updated);
                          }}
                          className="min-h-12 px-3 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:border-accent"
                        >
                          {rel.labels[lang]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setState((prev) => closeDetailDrawer(prev))}
                  className="flex-1 min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-semibold text-ink"
                >
                  ← {strings.backToTour}
                </button>
                <Link
                  href={resolveFeatureRoute(currentStop, primaryClientId)}
                  onClick={() => {
                    void persistProgress(state);
                    setTourActive(false);
                  }}
                  className="flex-1 min-h-12 px-4 rounded-lg bg-accent text-sm font-semibold text-on-accent inline-flex items-center justify-center"
                >
                  {strings.openLiveFeature} →
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function hasWhatsNewStops(
  role: FeatureRole,
  registryVersionSeen: string | null | undefined
): boolean {
  return buildTourStopsForRole({
    role,
    mode: 'whats_new',
    registryVersionSeen,
  }).length > 0;
}
