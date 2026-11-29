'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  groupedByWorkflow,
  resolveFeatureRoute,
  type FeatureRegistryEntry,
  type FeatureRole,
} from '@/lib/nav/registry';
import type { AccountantShellContext } from '@/lib/nav/queries';
import { logFeatureUsageAction } from '@/lib/nav/usage';
import { getNavStrings } from '@/lib/i18n/nav';
import { useTranslation } from '@/lib/i18n';
import type { SupportedLanguage } from '@/lib/i18n/types';
import { NavIcon } from './NavIcon';
import { CommandPalette } from './CommandPalette';
import { HelpAndTourDrawer } from './HelpAndTourDrawer';
import { InteractiveAppTour, hasWhatsNewStops } from '@/components/tour/InteractiveAppTour';
import { getTourIdForRole, type TourProgressRecord, type TourMode } from '@/lib/tour/machine';

const TOUR_SEEN_KEY = 'gst_saathi_ca_tour_seen_v1';

interface AccountantShellProps {
  brandName: string;
  firmName: string;
  userEmail: string;
  role: FeatureRole;
  shellContext: AccountantShellContext;
  logoutAction: () => Promise<void>;
  children: React.ReactNode;
  initialTourProgress?: TourProgressRecord;
}

function getBadgeForFeature(
  featureId: string,
  badges: AccountantShellContext['badges']
): number {
  switch (featureId) {
    case 'bill-review':
      return badges.billsToReview;
    case 'supplier-cases':
      return badges.openCases;
    case 'eway-bill-prep':
      return badges.expiringEway;
    case 'gstr3b-prefiling':
      return badges.gstr3bPending;
    default:
      return 0;
  }
}

function isFeatureActive(
  entry: FeatureRegistryEntry,
  pathname: string,
  clientId: string | null
): boolean {
  const resolved = resolveFeatureRoute(entry, clientId);
  if (entry.route === '/app') {
    return pathname === '/app';
  }
  if (entry.id === 'clients-directory') {
    return (
      pathname === '/app/clients' ||
      pathname === '/app/clients/new' ||
      /^\/app\/clients\/[^/]+(\/edit)?$/.test(pathname)
    );
  }
  if (entry.id === 'bill-review') {
    return /\/app\/clients\/[^/]+\/bills\/[^/]+$/.test(pathname) && !pathname.endsWith('/new');
  }
  if (entry.id === 'purchase-bills-upload') {
    return /\/app\/clients\/[^/]+\/bills(\/new)?$/.test(pathname);
  }
  return pathname === resolved || pathname.startsWith(`${resolved}/`);
}

export function AccountantShell({
  brandName,
  firmName,
  userEmail,
  role,
  shellContext,
  logoutAction,
  children,
  initialTourProgress,
}: AccountantShellProps) {
  const pathname = usePathname() ?? '/app';
  const { language, setLanguage } = useTranslation();
  const strings = getNavStrings(language);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tourTrigger, setTourTrigger] = useState<{ mode: TourMode; stepId?: string; nonce: number } | null>(null);

  const effectiveTourProgress: TourProgressRecord = useMemo(
    () =>
      initialTourProgress ?? {
        userId: 'standalone',
        firmId: null,
        tourId: getTourIdForRole(role),
        role,
        status: 'completed',
        lastStepId: null,
        registryVersionSeen: null,
        remindAfter: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    [initialTourProgress, role]
  );

  // Extract active clientId from URL if inside `/app/clients/[id]/...`
  const activeClientIdFromPath = useMemo(() => {
    const match = pathname.match(/^\/app\/clients\/([^/]+)/);
    if (match && match[1] !== 'new') return match[1];
    return shellContext.primaryClientId;
  }, [pathname, shellContext.primaryClientId]);

  const groups = useMemo(() => groupedByWorkflow(role), [role]);

  // Global Ctrl/Cmd + K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Show lightweight first-run tour once on initial visit if not seen yet
  useEffect(() => {
    try {
      const seen = window.localStorage.getItem(TOUR_SEEN_KEY);
      if (!seen && pathname === '/app') {
        window.localStorage.setItem(TOUR_SEEN_KEY, '1');
      }
    } catch {
      // Ignore storage errors
    }
  }, [pathname]);

  const renderNavItem = (entry: FeatureRegistryEntry, onNavigate?: () => void) => {
    const href = resolveFeatureRoute(entry, activeClientIdFromPath);
    const active = isFeatureActive(entry, pathname, activeClientIdFromPath);
    const count = getBadgeForFeature(entry.id, shellContext.badges);

    return (
      <Link
        key={entry.id}
        href={href}
        data-tour-id={entry.anchorId ?? undefined}
        onClick={() => {
          void logFeatureUsageAction({ featureId: entry.id, event: 'view' });
          onNavigate?.();
        }}
        aria-current={active ? 'page' : undefined}
        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium min-h-12 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          active
            ? 'bg-accent/10 text-ink border border-accent/30 font-semibold'
            : 'text-ink hover:bg-surface border border-transparent'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <NavIcon name={entry.icon} className="w-4 h-4 shrink-0 text-muted" />
          <span className="truncate">{entry.labels[language]}</span>
        </span>
        {count > 0 && (
          <span className="shrink-0 rounded-full bg-warning/15 text-warning border border-warning/25 px-2 py-0.5 text-xs font-bold">
            {count}
          </span>
        )}
      </Link>
    );
  };

  const langOptions: Array<{ code: SupportedLanguage; label: string }> = [
    { code: 'en', label: 'EN' },
    { code: 'hi', label: 'हि' },
    { code: 'mr', label: 'म' },
  ];

  return (
    <div className="min-h-screen bg-background text-ink flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-accent focus:text-on-accent focus:rounded-lg focus:outline-none focus:ring-2 focus:ring-accent font-medium text-sm"
      >
        Skip to main content
      </a>

      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-background">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link
              href="/app"
              className="text-lg sm:text-xl font-bold tracking-tight text-ink hover:text-accent transition-colors min-h-12 inline-flex items-center shrink-0"
            >
              {brandName}
            </Link>
            <span className="hidden sm:inline-flex items-center rounded-full bg-surface px-3 py-1 text-xs font-medium text-ink border border-line truncate max-w-[180px]">
              {firmName || 'Firm'}
            </span>
          </div>

          {/* Search + Help + Language + Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={strings.searchButton}
              className="min-h-12 px-3 sm:px-4 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:border-accent transition-colors inline-flex items-center gap-2"
            >
              <NavIcon name="compass" className="w-4 h-4 text-muted" />
              <span className="hidden sm:inline">{strings.searchButton}</span>
              <kbd className="hidden md:inline rounded border border-line bg-background px-1.5 py-0.5 text-[11px] font-mono text-muted">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label={strings.helpButton}
              className="relative min-h-12 min-w-12 px-3 rounded-lg border border-line bg-surface text-sm font-bold text-ink hover:border-accent transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <span>?</span>
              <span className="hidden md:inline text-xs font-medium">{strings.helpButton}</span>
              {hasWhatsNewStops(role, effectiveTourProgress.registryVersionSeen) && (
                <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-warning border-2 border-background" aria-label="New features available" />
              )}
            </button>

            <div
              className="hidden sm:flex items-center gap-0.5 border border-line rounded-lg p-0.5 bg-surface"
              role="group"
              aria-label="Language"
            >
              {langOptions.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  aria-pressed={language === opt.code}
                  className={`min-h-12 px-2.5 rounded-md text-xs font-semibold transition-colors ${
                    language === opt.code
                      ? 'bg-accent text-on-accent'
                      : 'text-ink hover:bg-background'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span
              className="hidden lg:inline text-xs font-medium text-muted truncate max-w-[160px]"
              title={userEmail}
            >
              {userEmail}
            </span>

            <form action={logoutAction}>
              <button
                type="submit"
                className="min-h-12 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-surface text-ink border border-line hover:bg-background transition-colors"
              >
                Log out
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Main Workspace: Desktop Workflow Sidebar + Content */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex">
        <aside
          aria-label="Workflow navigation"
          className="hidden lg:block w-64 shrink-0 border-r border-line bg-background px-3 py-5 space-y-5"
        >
          {groups.map((grp) => (
            <div key={grp.group} className="space-y-1">
              <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-muted">
                {grp.labels[language]}
              </div>
              <nav aria-label={grp.labels.en} className="space-y-0.5">
                {grp.items.map((item) => renderNavItem(item))}
              </nav>
            </div>
          ))}
        </aside>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 min-w-0 px-4 py-6 pb-24 lg:pb-10 sm:px-6 lg:px-8 focus:outline-none"
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation + Workflow Menu Sheet (< 1024px) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-background px-2 py-1 grid grid-cols-4 gap-1"
      >
        <Link
          href="/app"
          className={`min-h-12 flex flex-col items-center justify-center rounded-lg text-[11px] font-medium ${
            pathname === '/app' ? 'text-accent font-semibold bg-accent/10' : 'text-ink'
          }`}
        >
          <NavIcon name="home" className="w-5 h-5" />
          <span className="truncate">Home</span>
        </Link>
        <Link
          href="/app/clients"
          className={`min-h-12 flex flex-col items-center justify-center rounded-lg text-[11px] font-medium ${
            pathname.startsWith('/app/clients') ? 'text-accent font-semibold bg-accent/10' : 'text-ink'
          }`}
        >
          <NavIcon name="users" className="w-5 h-5" />
          <span className="truncate">Clients</span>
        </Link>
        <Link
          href="/app/cases"
          className={`min-h-12 flex flex-col items-center justify-center rounded-lg text-[11px] font-medium relative ${
            pathname.startsWith('/app/cases') ? 'text-accent font-semibold bg-accent/10' : 'text-ink'
          }`}
        >
          <NavIcon name="message-square" className="w-5 h-5" />
          <span className="truncate">Cases</span>
          {shellContext.badges.openCases > 0 && (
            <span className="absolute top-1 right-3 rounded-full bg-warning text-ink px-1.5 text-[10px] font-bold">
              {shellContext.badges.openCases}
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="min-h-12 flex flex-col items-center justify-center rounded-lg text-[11px] font-medium text-ink hover:bg-surface"
        >
          <NavIcon name="compass" className="w-5 h-5" />
          <span className="truncate">{strings.menuButton}</span>
        </button>
      </nav>

      {/* Mobile Full Workflow Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex justify-end bg-ink/40"
          role="dialog"
          aria-modal="true"
          aria-label="Workflow Menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-full max-w-xs bg-background h-full border-l border-line p-4 overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <span className="font-bold text-ink">{firmName || brandName}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-medium text-ink"
              >
                {strings.closeLabel}
              </button>
            </div>

            <div className="flex items-center gap-1 border border-line rounded-lg p-1 bg-surface">
              {langOptions.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  className={`flex-1 min-h-12 rounded-md text-xs font-semibold ${
                    language === opt.code ? 'bg-accent text-on-accent' : 'text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {groups.map((grp) => (
              <div key={grp.group} className="space-y-1">
                <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-muted">
                  {grp.labels[language]}
                </div>
                <div className="space-y-0.5">
                  {grp.items.map((item) =>
                    renderNavItem(item, () => setMobileMenuOpen(false))
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Command Palette (Ctrl/Cmd + K) */}
      <CommandPalette
        role={role}
        lang={language}
        primaryClientId={activeClientIdFromPath}
        clients={shellContext.clients}
        bills={shellContext.bills}
        cases={shellContext.cases}
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />

      {/* Contextual Help Drawer & Interactive App Tour */}
      <HelpAndTourDrawer
        role={role}
        lang={language}
        helpOpen={helpOpen}
        onCloseHelp={() => setHelpOpen(false)}
        tourOpen={false}
        useExternalTour
        tourStatus={effectiveTourProgress.status}
        hasWhatsNew={hasWhatsNewStops(role, effectiveTourProgress.registryVersionSeen)}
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
        onShowChecklist={() => {
          window.dispatchEvent(new CustomEvent('gst-saathi-show-checklist'));
        }}
      />

      {/* Full Interactive App Tour (feature-by-feature with spotlights) */}
      <InteractiveAppTour
        role={role}
        lang={language}
        primaryClientId={activeClientIdFromPath}
        initialProgress={effectiveTourProgress}
        externalTrigger={tourTrigger}
        hasEmptyData={shellContext.clients.length === 0}
      />
    </div>
  );
}
