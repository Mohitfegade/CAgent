'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  resolveFeatureRoute,
  searchFeatures,
  type FeatureRole,
} from '@/lib/nav/registry';
import { logFeatureUsageAction } from '@/lib/nav/usage';
import type {
  SearchableBillItem,
  SearchableCaseItem,
  SearchableClientItem,
} from '@/lib/nav/queries';
import { getNavStrings } from '@/lib/i18n/nav';
import type { SupportedLanguage } from '@/lib/i18n/types';
import { NavIcon } from './NavIcon';

interface CommandPaletteProps {
  role: FeatureRole;
  lang: SupportedLanguage;
  primaryClientId: string | null;
  clients: SearchableClientItem[];
  bills: SearchableBillItem[];
  cases: SearchableCaseItem[];
  open: boolean;
  onClose: () => void;
}

interface PaletteResultItem {
  id: string;
  group: 'features' | 'clients' | 'bills' | 'cases';
  label: string;
  sublabel: string;
  href: string;
  featureId?: string;
}

export function CommandPalette({
  role,
  lang,
  primaryClientId,
  clients,
  bills,
  cases,
  open,
  onClose,
}: CommandPaletteProps) {
  const router = useRouter();
  const strings = getNavStrings(lang);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const handleClose = () => {
    setQuery('');
    setActiveIndex(0);
    onClose();
  };

  const results = useMemo<PaletteResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteResultItem[] = [];

    const matchedFeatures = searchFeatures(q, role).slice(0, 6);
    for (const f of matchedFeatures) {
      out.push({
        id: `feat-${f.id}`,
        group: 'features',
        label: f.labels[lang],
        sublabel: f.whatItDoes[lang],
        href: resolveFeatureRoute(f, primaryClientId),
        featureId: f.id,
      });
    }

    if (role !== 'owner') {
      const matchedClients = clients
        .filter(
          (c) =>
            !q ||
            c.name.toLowerCase().includes(q) ||
            c.gstin.toLowerCase().includes(q)
        )
        .slice(0, 4);

      for (const c of matchedClients) {
        out.push({
          id: `client-${c.id}`,
          group: 'clients',
          label: c.name,
          sublabel: c.gstin,
          href: `/app/clients/${encodeURIComponent(c.id)}`,
          featureId: 'clients-directory',
        });
      }

      const matchedBills = bills
        .filter(
          (b) =>
            !q ||
            b.invoiceNo.toLowerCase().includes(q) ||
            b.vendorName.toLowerCase().includes(q) ||
            b.clientName.toLowerCase().includes(q)
        )
        .slice(0, 4);

      for (const b of matchedBills) {
        out.push({
          id: `bill-${b.id}`,
          group: 'bills',
          label: `${b.invoiceNo} — ${b.vendorName}`,
          sublabel: `${b.clientName} · ${b.status}`,
          href: `/app/clients/${encodeURIComponent(b.clientId)}/bills/${encodeURIComponent(b.documentId)}`,
          featureId: 'bill-review',
        });
      }

      const matchedCases = cases
        .filter(
          (cs) =>
            !q ||
            cs.title.toLowerCase().includes(q) ||
            cs.supplierName.toLowerCase().includes(q) ||
            cs.clientName.toLowerCase().includes(q)
        )
        .slice(0, 4);

      for (const cs of matchedCases) {
        out.push({
          id: `case-${cs.id}`,
          group: 'cases',
          label: cs.title,
          sublabel: `${cs.clientName} · ${cs.status}`,
          href: `/app/clients/${encodeURIComponent(cs.clientId)}/cases/${encodeURIComponent(cs.id)}`,
          featureId: 'supplier-cases',
        });
      }
    }

    return out;
  }, [query, role, lang, primaryClientId, clients, bills, cases]);

  if (!open) return null;

  const selectItem = (item: PaletteResultItem) => {
    if (item.featureId) {
      void logFeatureUsageAction({
        featureId: item.featureId,
        event: 'search_select',
      });
    }
    handleClose();
    router.push(item.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev + 1) % results.length
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length
      );
      return;
    }
    if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      selectItem(results[activeIndex]);
    }
  };

  const groups: Array<PaletteResultItem['group']> = [
    'features',
    'clients',
    'bills',
    'cases',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 p-4 pt-14 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label={strings.searchButton}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="w-full max-w-xl rounded-xl border border-line bg-background shadow-xl overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 bg-surface">
          <NavIcon name="compass" className="w-5 h-5 text-muted shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={strings.searchPlaceholder}
            aria-label={strings.searchPlaceholder}
            className="w-full bg-transparent text-sm sm:text-base text-ink placeholder:text-muted focus:outline-none min-h-12"
          />
          <button
            type="button"
            onClick={handleClose}
            className="min-h-12 px-3 rounded-lg text-xs font-medium text-muted hover:text-ink border border-line bg-background"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3" role="listbox">
          {results.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              {strings.searchEmpty}
            </p>
          ) : (
            groups.map((grp) => {
              const groupItems = results.filter((r) => r.group === grp);
              if (groupItems.length === 0) return null;

              return (
                <div key={grp} className="space-y-1">
                  <div className="px-3 pt-1 text-xs font-semibold uppercase tracking-wider text-muted">
                    {strings.searchGroups[grp]}
                  </div>
                  {groupItems.map((item) => {
                    const idx = results.findIndex((r) => r.id === item.id);
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => selectItem(item)}
                        onMouseEnter={() => setActiveIndex(idx)}
                        className={`w-full text-left rounded-lg px-3 py-2.5 min-h-12 flex flex-col justify-center transition-colors ${
                          isActive
                            ? 'bg-accent/10 text-ink border border-accent/30'
                            : 'hover:bg-surface text-ink border border-transparent'
                        }`}
                      >
                        <span className="text-sm font-semibold truncate">
                          {item.label}
                        </span>
                        <span className="text-xs text-muted truncate">
                          {item.sublabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
