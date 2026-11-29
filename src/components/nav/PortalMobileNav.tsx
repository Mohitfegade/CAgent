'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslation } from '@/lib/i18n';
import { getNavStrings } from '@/lib/i18n/nav';
import { NavIcon } from './NavIcon';
import { HelpAndTourDrawer } from './HelpAndTourDrawer';
import { InteractiveAppTour, hasWhatsNewStops } from '@/components/tour/InteractiveAppTour';
import { getTourIdForRole, type TourProgressRecord, type TourMode } from '@/lib/tour/machine';

interface PortalMobileNavProps {
  defaultClientId?: string | null;
  initialTourProgress?: TourProgressRecord;
}

/**
 * Owner Portal mobile bottom bar (max 4 tabs: Upload, My Bills, To Pay, Transport)
 * + floating Help (?) / Tour access. Plain language, 48px+ targets, en/hi/mr.
 */
export function PortalMobileNav({ defaultClientId, initialTourProgress }: PortalMobileNavProps) {
  const pathname = usePathname() ?? '/portal';
  const searchParams = useSearchParams();
  const { language } = useTranslation();
  const strings = getNavStrings(language);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tourTrigger, setTourTrigger] = useState<{ mode: TourMode; stepId?: string; nonce: number } | null>(null);

  const effectiveTourProgress: TourProgressRecord = initialTourProgress ?? {
    userId: 'standalone-owner',
    firmId: null,
    tourId: getTourIdForRole('owner'),
    role: 'owner',
    status: 'completed',
    lastStepId: null,
    registryVersionSeen: null,
    remindAfter: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const showWhatsNew = hasWhatsNewStops('owner', effectiveTourProgress.registryVersionSeen);

  const clientParam = searchParams.get('client') || defaultClientId || '';
  const query = clientParam ? `?client=${encodeURIComponent(clientParam)}` : '';

  const tabs = [
    {
      id: 'upload',
      label: strings.portalTabs.upload,
      tooltip: strings.portalTabs.uploadHint,
      href: `/portal/bills${query}#upload`,
      icon: 'upload' as const,
      active: pathname === '/portal',
      tourId: undefined,
    },
    {
      id: 'my-bills',
      label: strings.portalTabs.myBills,
      tooltip: strings.portalTabs.myBillsHint,
      href: `/portal/bills${query}`,
      icon: 'file-check' as const,
      active: pathname.startsWith('/portal/bills'),
      tourId: 'tour-portal-bills',
    },
    {
      id: 'to-pay',
      label: strings.portalTabs.toPay,
      tooltip: strings.portalTabs.toPayHint,
      href: `/portal/tax-summary${query}`,
      icon: 'calculator' as const,
      active: pathname.startsWith('/portal/tax-summary'),
      tourId: 'tour-portal-tax-summary',
    },
    {
      id: 'transport',
      label: strings.portalTabs.transport,
      tooltip: strings.portalTabs.transportHint,
      href: `/portal/eway${query}`,
      icon: 'truck' as const,
      active: pathname.startsWith('/portal/eway'),
      tourId: 'tour-portal-eway',
    },
  ];

  return (
    <>
      {/* Help (?) trigger accessible on mobile & desktop */}
      <button
        type="button"
        onClick={() => setHelpOpen(true)}
        aria-label={strings.helpButton}
        className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-30 min-h-12 min-w-12 px-4 rounded-full bg-surface border border-line shadow-md text-sm font-bold text-ink hover:border-accent transition-colors inline-flex items-center justify-center gap-1.5"
      >
        <span>?</span>
        <span className="text-xs font-semibold">{strings.helpButton}</span>
        {showWhatsNew && (
          <span
            className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-warning border-2 border-background"
            aria-label="New features available"
          />
        )}
      </button>

      {/* Max 4 bottom tabs on mobile */}
      <nav
        aria-label="Owner quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-background px-2 py-1 grid grid-cols-4 gap-1"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            title={tab.tooltip}
            data-tour-id={tab.tourId}
            aria-current={tab.active ? 'page' : undefined}
            className={`min-h-12 flex flex-col items-center justify-center rounded-lg px-1 py-1 text-[11px] font-medium transition-colors ${
              tab.active
                ? 'bg-accent/10 text-accent font-semibold'
                : 'text-ink hover:bg-surface'
            }`}
          >
            <NavIcon name={tab.icon} className="w-5 h-5" />
            <span className="truncate max-w-full mt-0.5">{tab.label}</span>
          </Link>
        ))}
      </nav>

      <HelpAndTourDrawer
        role="owner"
        lang={language}
        helpOpen={helpOpen}
        onCloseHelp={() => setHelpOpen(false)}
        tourOpen={false}
        useExternalTour
        tourStatus={effectiveTourProgress.status}
        hasWhatsNew={showWhatsNew}
        onStartTour={() => {
          setTourTrigger({ mode: 'full', nonce: Date.now() });
        }}
        onStartWhatsNew={() => {
          setTourTrigger({ mode: 'whats_new', nonce: Date.now() });
        }}
        onStartTourAtFeature={(featureId) => {
          setTourTrigger({ mode: 'full', stepId: featureId, nonce: Date.now() });
        }}
        onCloseTour={() => {}}
      />

      {/* Full Interactive Owner Tour */}
      <InteractiveAppTour
        role="owner"
        lang={language}
        primaryClientId={defaultClientId ?? null}
        initialProgress={effectiveTourProgress}
        externalTrigger={tourTrigger}
      />
    </>
  );
}
