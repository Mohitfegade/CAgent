import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FEATURE_REGISTRY, visibleFor } from '@/lib/nav/registry';
import { getTourStrings } from '@/lib/i18n/tour';
import { InteractiveAppTour, hasWhatsNewStops } from '@/components/tour/InteractiveAppTour';
import { FeatureDetailClient } from '@/components/nav/FeatureDetailClient';
import { AccountantShell } from '@/components/nav/AccountantShell';
import { PortalNav } from '@/app/(portal)/portal/PortalNav';
import { PortalMobileNav } from '@/components/nav/PortalMobileNav';
import type { TourProgressRecord } from '../machine';
import type { AccountantShellContext } from '@/lib/nav/queries';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/app',
  useSearchParams: () => new URLSearchParams('client=c1'),
}));

vi.mock('@/lib/tour/actions', () => ({
  saveTourProgressAction: vi.fn(async () => ({ success: true })),
}));

vi.mock('@/lib/nav/usage', () => ({
  logFeatureUsageAction: vi.fn(async () => undefined),
}));

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    language: 'en' as const,
    setLanguage: vi.fn(),
    t: (k: string) => k,
  }),
}));

const BASE_SHELL_CONTEXT: AccountantShellContext = {
  badges: { billsToReview: 2, openCases: 1, expiringEway: 1, gstr3bPending: 1 },
  primaryClientId: 'c1',
  clients: [{ id: 'c1', name: 'Sharma Stores', gstin: '27FAKES1234A1ZJ' }],
  bills: [],
  cases: [],
  nextActions: [],
  checklistSignals: {
    clientsCount: 1,
    invitedOwnersCount: 1,
    billsUploadedCount: 1,
    billsReviewedCount: 1,
    gstr2bImportedCount: 1,
    reconRunsCount: 1,
    exportsOr3bCount: 0,
    supplierCasesCount: 0,
    activeClientId: 'c1',
  },
};

function makeProgress(
  role: TourProgressRecord['role'],
  overrides: Partial<TourProgressRecord> = {}
): TourProgressRecord {
  return {
    userId: 'u1',
    firmId: 'f1',
    tourId: role === 'owner' ? 'owner-onboarding' : role === 'intake' ? 'intake-onboarding' : 'ca-onboarding',
    role,
    status: 'in_progress',
    lastStepId: null,
    registryVersionSeen: '2026.11.29.1',
    remindAfter: null,
    updatedAt: '2026-11-29T10:00:00.000Z',
    ...overrides,
  };
}

describe('Interactive App Tour Accessibility, 375px Layout & Anchor Coverage', () => {
  it('renders first-login welcome prompt with Remind me later and 48px targets', () => {
    const strings = getTourStrings('en');
    const html = renderToStaticMarkup(
      <InteractiveAppTour
        role="staff"
        lang="en"
        primaryClientId="c1"
        initialProgress={makeProgress('staff', { status: 'not_started', remindAfter: null })}
      />
    );

    expect(html).toContain(strings.firstLoginTitle);
    expect(html).toContain(strings.startTourNow);
    expect(html).toContain(strings.remindMeLater);
    expect(html).toContain('min-h-12');
  });

  it('renders active tour dialog with aria-modal, aria-live, progress, mobile bottom sheet, and all 5 controls', () => {
    const strings = getTourStrings('en');
    const html = renderToStaticMarkup(
      <InteractiveAppTour
        role="staff"
        lang="en"
        primaryClientId="c1"
        initialProgress={makeProgress('staff', { status: 'in_progress', lastStepId: 'bill-review' })}
        externalTrigger={{ mode: 'full', stepId: 'bill-review', nonce: 1 }}
        hasEmptyData
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('Feature 4 of 15');
    expect(html).toContain(strings.nextFeature);
    expect(html).toContain(strings.back);
    expect(html).toContain(strings.skipTour);
    expect(html).toContain(strings.readInDetail);
    expect(html).toContain(strings.takeMeThere);
    expect(html).toContain(strings.sampleDataBadge);
    // Mobile 375px bottom sheet & reduced motion support
    expect(html).toContain('inset-x-0 bottom-0');
    expect(html).toContain('motion-reduce:transition-none');
    expect(html).toContain('min-h-12');
  });

  it('renders Hindi and Marathi localized tour UI and stop copy', () => {
    const hiHtml = renderToStaticMarkup(
      <InteractiveAppTour
        role="owner"
        lang="hi"
        primaryClientId="c1"
        initialProgress={makeProgress('owner', { status: 'in_progress' })}
        externalTrigger={{ mode: 'full', stepId: 'portal-tax-summary', nonce: 1 }}
      />
    );
    expect(hiHtml).toContain(getTourStrings('hi').nextFeature);
    expect(hiHtml).toContain(getTourStrings('hi').readInDetail);
    expect(hiHtml).toContain('फीचर 3 / 4');

    const mrHtml = renderToStaticMarkup(
      <InteractiveAppTour
        role="owner"
        lang="mr"
        primaryClientId="c1"
        initialProgress={makeProgress('owner', { status: 'in_progress' })}
        externalTrigger={{ mode: 'full', stepId: 'portal-eway', nonce: 1 }}
      />
    );
    expect(mrHtml).toContain(getTourStrings('mr').finishTour);
    expect(mrHtml).toContain(getTourStrings('mr').skipTour);
    expect(mrHtml).toContain('सुविधा 4 / 4');
  });

  it('computes Whats New availability and renders mini-tour when new version features exist', () => {
    expect(hasWhatsNewStops('staff', '2026.11.29.1')).toBe(true);
    expect(hasWhatsNewStops('owner', '2026.11.29.1')).toBe(true);
    expect(hasWhatsNewStops('staff', '2026.11.29.2')).toBe(false);

    const html = renderToStaticMarkup(
      <InteractiveAppTour
        role="staff"
        lang="en"
        primaryClientId="c1"
        initialProgress={makeProgress('staff', { status: 'completed', registryVersionSeen: '2026.11.29.1' })}
        externalTrigger={{ mode: 'whats_new', nonce: 1 }}
      />
    );
    expect(html).toContain('Feature 1 of 2');
    expect(html).toContain('E-Way Bill Prep');
  });

  it('renders FeatureDetailClient with Back to tour link, Open live feature CTA, step-by-step, and willNotDo', () => {
    const feature = FEATURE_REGISTRY.find((f) => f.id === 'gstr3b-prefiling')!;
    const html = renderToStaticMarkup(
      <FeatureDetailClient
        feature={feature}
        role="staff"
        primaryClientId="c1"
        fromTour
        stepId="gstr3b-prefiling"
      />
    );

    expect(html).toContain('/app?resumeTour=gstr3b-prefiling');
    expect(html).toContain('/app/clients/c1/gstr3b');
    expect(html).toContain('What it does');
    expect(html).toContain('Step-by-step');
    expect(html).toContain('What it will NOT do');
    expect(html).toContain('min-h-12');
  });

  it('hides financial related features from intake users in FeatureDetailClient and routes back to /app/intake', () => {
    const feature = FEATURE_REGISTRY.find((f) => f.id === 'intake-queue')!;
    const html = renderToStaticMarkup(
      <FeatureDetailClient
        feature={feature}
        role="intake"
        primaryClientId="c1"
        fromTour
        stepId="intake-queue"
      />
    );

    expect(html).toContain('/app/intake?resumeTour=intake-queue');
    expect(html).not.toContain('GSTR-3B Pre-Filing');
    expect(html).not.toContain('Bill Review');
  });

  it('ANCHOR-COVERAGE: renders data-tour-id anchors for every admin, staff, and intake sidebar feature in AccountantShell', () => {
    for (const role of ['admin', 'staff', 'intake'] as const) {
      const html = renderToStaticMarkup(
        <AccountantShell
          brandName="GST Saathi"
          firmName="Demo Firm"
          userEmail="ca@example.com"
          role={role}
          shellContext={BASE_SHELL_CONTEXT}
          logoutAction={async () => undefined}
          initialTourProgress={makeProgress(role, { status: 'completed' })}
        >
          <div>Workspace Content</div>
        </AccountantShell>
      );

      for (const entry of visibleFor(role)) {
        expect(
          html,
          `Missing data-tour-id="${entry.anchorId}" for feature "${entry.id}" (role=${role})`
        ).toContain(`data-tour-id="${entry.anchorId}"`);
      }

      if (role === 'intake') {
        expect(html).not.toContain('data-tour-id="tour-nav-gstr3b-prefiling"');
      }
    }
  });

  it('ANCHOR-COVERAGE: renders data-tour-id anchors for every Owner portal tour stop in PortalNav & PortalMobileNav', () => {
    const navHtml = renderToStaticMarkup(
      <PortalNav
        clients={[{ id: 'c1', name: 'Sharma Stores', role: 'owner' }]}
        brandName="GST Saathi"
      />
    );
    const mobileHtml = renderToStaticMarkup(
      <PortalMobileNav
        defaultClientId="c1"
        initialTourProgress={makeProgress('owner', { status: 'completed' })}
      />
    );
    const combinedHtml = `${navHtml}\n${mobileHtml}`;

    for (const entry of visibleFor('owner')) {
      expect(
        combinedHtml,
        `Missing owner portal data-tour-id="${entry.anchorId}" for feature "${entry.id}"`
      ).toContain(`data-tour-id="${entry.anchorId}"`);
    }
  });
});
