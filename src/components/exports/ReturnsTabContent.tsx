'use client';

import React, { useState, useEffect, useTransition } from 'react';
import Link from 'next/link';
import type { ClientListItem } from '@/lib/clients/types';
import type { ReturnPeriodReadiness, ExportItem, ExportKind, ExportGenerationResult } from '@/lib/exports/types';
import {
  getReturnPeriodReadinessAction,
  getExportsForPeriodAction,
  getAvailableReturnPeriodsAction,
} from '@/lib/exports/actions';
import { parseFp } from '@/lib/period';
import { ReadinessChecklist } from './ReadinessChecklist';
import { ExportCard } from './ExportCard';

interface ReturnsTabContentProps {
  client: ClientListItem;
  isFirmAdmin?: boolean;
  initialPeriodFp?: string;
}

export function ReturnsTabContent({
  client,
  isFirmAdmin = false,
  initialPeriodFp = '042026',
}: ReturnsTabContentProps) {
  const [selectedPeriodFp, setSelectedPeriodFp] = useState<string>(initialPeriodFp);
  const [availablePeriods, setAvailablePeriods] = useState<string[]>([
    '042026',
    '032026',
    '022026',
    '012026',
  ]);
  const [readiness, setReadiness] = useState<ReturnPeriodReadiness | null>(null);
  const [exportsList, setExportsList] = useState<ExportItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPending, startTransition] = useTransition();

  // Load available periods on mount
  useEffect(() => {
    let isMounted = true;
    getAvailableReturnPeriodsAction(client.id)
      .then((periods) => {
        if (isMounted && periods.length > 0) {
          setAvailablePeriods(periods);
          if (!periods.includes(selectedPeriodFp)) {
            setSelectedPeriodFp(periods[0]);
          }
        }
      })
      .catch((err) => {
        console.warn('Failed to load available return periods:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [client.id, selectedPeriodFp]);

  // Load readiness and exports for selected period
  useEffect(() => {
    let isMounted = true;

    Promise.all([
      getReturnPeriodReadinessAction(client.id, selectedPeriodFp),
      getExportsForPeriodAction(client.id, selectedPeriodFp),
    ])
      .then(([readyData, exportsData]) => {
        if (isMounted) {
          setReadiness(readyData);
          setExportsList(exportsData);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load return period readiness / exports:', err);
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [client.id, selectedPeriodFp]);

  const handlePeriodChange = (newPeriod: string) => {
    setIsLoading(true);
    startTransition(() => {
      setSelectedPeriodFp(newPeriod);
    });
  };

  const handleExportGenerated = (result: ExportGenerationResult) => {
    setExportsList((prev) => {
      const filtered = prev.filter((e) => e.kind !== result.exportRecord.kind);
      return [result.exportRecord, ...filtered];
    });
  };

  // Group exports by kind
  const exportsByKind: Record<ExportKind, ExportItem | null> = {
    ims_action_sheet: exportsList.find((e) => e.kind === 'ims_action_sheet') || null,
    recon_summary: exportsList.find((e) => e.kind === 'recon_summary') || null,
    gstr1_json: exportsList.find((e) => e.kind === 'gstr1_json') || null,
  };

  const formatPeriodDisplay = (fp: string) => {
    try {
      const { monthName, year } = parseFp(fp);
      return `${monthName} ${year} (${fp})`;
    } catch {
      return fp;
    }
  };

  return (
    <div className="space-y-8" role="region" aria-label="Returns and statutory exports workspace">
      {/* Quick Action Header & Period Selector */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-ink">
                Returns & Statutory Exports Workspace
              </h2>
              {isFirmAdmin && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border border-line bg-surface text-muted">
                  Firm Admin
                </span>
              )}
            </div>
            <p className="text-sm text-muted">
              Prepare, review, approve, and seal GST return draft payloads, reconciliation audit summaries, and official IMS action sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/app/clients/${client.id}/sales`}
              className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-lg border border-line bg-surface text-ink text-sm font-semibold hover:bg-surface/80 transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4 mr-2"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Import Sales CSV
            </Link>

            {/* Period Selector Dropdown */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="period-select"
                className="text-xs font-semibold uppercase tracking-wider text-muted sr-only md:not-sr-only"
              >
                Period:
              </label>
              <select
                id="period-select"
                value={selectedPeriodFp}
                onChange={(e) => handlePeriodChange(e.target.value)}
                disabled={isPending}
                aria-label="Select GST return filing period"
                className="min-h-[48px] px-4 py-2 rounded-lg border border-line bg-surface text-ink text-sm font-semibold hover:border-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {availablePeriods.map((fp) => (
                  <option key={fp} value={fp}>
                    {formatPeriodDisplay(fp)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Statutory Guidance Banner */}
      <div
        role="note"
        aria-label="Statutory compliance notice"
        className="rounded-xl border border-line bg-surface/50 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-muted"
      >
        <div className="flex items-center gap-2">
          <svg
            aria-hidden="true"
            className="w-4 h-4 text-ink flex-shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span className="text-ink font-medium">
            Statutory Rule: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
          </span>
        </div>

        <span className="font-medium text-muted">
          Filing stays human on gst.gov.in
        </span>
      </div>

      {/* Pre-Filing Readiness Checklist */}
      {readiness ? (
        <ReadinessChecklist readiness={readiness} isLoading={isLoading} />
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-line bg-surface/30 p-8 text-center text-muted animate-pulse"
        >
          Evaluating pre-filing return readiness...
        </div>
      )}

      {/* Export Artifacts Grid */}
      <section aria-labelledby="export-artifacts-heading" className="space-y-4">
        <div>
          <h3 id="export-artifacts-heading" className="text-lg font-bold text-ink">
            Statutory Return & Audit Exports
          </h3>
          <p className="mt-1 text-sm text-muted">
            Approve and seal portal-ready artifacts for offline tool validation, client sign-off, and statutory IMS compliance.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <ExportCard
            clientId={client.id}
            periodFp={selectedPeriodFp}
            kind="ims_action_sheet"
            exportItem={exportsByKind.ims_action_sheet}
            onExportGenerated={handleExportGenerated}
          />

          <ExportCard
            clientId={client.id}
            periodFp={selectedPeriodFp}
            kind="recon_summary"
            exportItem={exportsByKind.recon_summary}
            onExportGenerated={handleExportGenerated}
          />

          <ExportCard
            clientId={client.id}
            periodFp={selectedPeriodFp}
            kind="gstr1_json"
            exportItem={exportsByKind.gstr1_json}
            onExportGenerated={handleExportGenerated}
          />
        </div>
      </section>

      {/* Human-In-The-Loop Air-Gapped Boundary Notice */}
      <footer className="rounded-xl border border-line bg-surface p-6 text-xs text-muted space-y-2">
        <h4 className="font-semibold text-ink uppercase tracking-wider text-[11px]">
          Filing Boundary & Cryptographic Verification
        </h4>
        <p className="leading-relaxed">
          GST Saathi generates cryptographically signed offline return draft payloads and reconciliation audit summaries. The system strictly respects statutory boundaries: returns are not auto-filed. The accountant or authorized signatory conducts final validation in the GSTN Offline Utility and uploads the file to the GST Portal (gst.gov.in) with Digital Signature Certificate (DSC) or Aadhaar OTP sign-off.
        </p>
        <p className="leading-relaxed text-[11px] text-muted">
          All export actions compute an immutable SHA-256 seal and generate an auditable record in the firm&apos;s statutory ledger.
        </p>
      </footer>
    </div>
  );
}

export default ReturnsTabContent;
