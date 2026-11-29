'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatINR } from '@/lib/money';
import { formatFp, getGstr3bDueDate, parseFp } from '@/lib/period';
import {
  addTaxHeadsPaise,
  getGstr3bRulesConfig,
  sumTaxHeadsPaise,
  zeroTaxHeadsPaise,
} from '@/lib/gstr3b/rules';
import {
  importPortalGstr3bAction,
  markGstr3bFiledManuallyAction,
  markGstr3bReadyToFileAction,
  recomputeGstr3bRunAction,
  resolveGstr3bDiffAction,
} from '@/lib/gstr3b/actions';
import { buildGstr3bPaymentReminderDraft } from '@/lib/gstr3b/whatsapp';
import type { Scheme } from '@/lib/domain/tenancy';
import type {
  Gstr3bDiffCategory,
  Gstr3bDiffRow,
  Gstr3bPortalSummary,
  Gstr3bRunRecord,
  Gstr3bRunStatus,
  Gstr3bTable31,
  Gstr3bTable4,
  TaxHeadsPaise,
  TaxLiabilityRowPaise,
} from '@/lib/gstr3b/types';
import { useTranslation } from '@/lib/i18n';
import type { SupportedLanguage } from '@/lib/i18n/types';
import {
  formatGstr3bMessage,
  getGstr3bDictionary,
} from '@/lib/i18n/gstr3b';

export type Gstr3bTabId =
  | 'computed_vs_portal'
  | 'itc_utilization'
  | 'payment_plan'
  | 'blockers';

export interface AccountantGstr3bClientProps {
  clientId: string;
  clientName: string;
  clientGstin: string;
  clientScheme: Scheme;
  clientStateCode: string;
  clientPhone?: string | null;
  firmName?: string;
  initialPeriod: string;
  initialRun: Gstr3bRunRecord;
  initialDiffs: Gstr3bDiffRow[];
  initialPortalSummary: Gstr3bPortalSummary | null;
  workingsCsv: string;
  workingsHtml: string;
  pmt06Csv: string;
  initialLang?: SupportedLanguage;
}

const RUN_STATUS_CLASSES: Record<Gstr3bRunStatus, string> = {
  draft: 'bg-surface text-muted border-line',
  imported: 'bg-blue-50 text-blue-800 border-blue-200',
  diff_review: 'bg-amber-50 text-amber-800 border-amber-200',
  ready_to_file: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  filed_manually: 'bg-emerald-100 text-emerald-900 border-emerald-300',
};

const DIFF_CATEGORY_CLASSES: Record<Gstr3bDiffCategory, string> = {
  missing_in_gstr1: 'bg-red-50 text-red-800 border-red-200',
  ims_action_differs: 'bg-amber-50 text-amber-800 border-amber-200',
  period_shift: 'bg-blue-50 text-blue-800 border-blue-200',
  rounding: 'bg-surface text-muted border-line',
  rcm_mismatch: 'bg-red-50 text-red-800 border-red-200',
  unknown: 'bg-amber-50 text-amber-900 border-amber-300',
};

function formatPaise(paise: number | bigint | undefined | null): string {
  if (paise === undefined || paise === null) {
    return formatINR(BigInt(0));
  }
  const big = typeof paise === 'bigint' ? paise : BigInt(Math.trunc(paise));
  return formatINR(big);
}

function buildRecentPeriods(anchorPeriod: string, count = 12): string[] {
  const { month, year } = parseFp(anchorPeriod);
  const periods: string[] = [];
  let m = month;
  let y = year;
  for (let i = 0; i < count; i++) {
    periods.push(formatFp(m, y));
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return periods;
}

function formatPeriodOptionLabel(fp: string): string {
  try {
    const { monthName, year } = parseFp(fp);
    return `${monthName.slice(0, 3)} ${year} (${fp})`;
  } catch {
    return fp;
  }
}

function formatDueDateDisplay(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDueDateSlash(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

interface Table31RowDef {
  key: keyof Gstr3bTable31;
  refPrefix: string;
  labelKey:
    | 'outwardTaxable31a'
    | 'zeroRated31b'
    | 'nilExempt31c'
    | 'inwardRcm31d'
    | 'nonGst31e';
}

const TABLE_31_ROWS: Table31RowDef[] = [
  { key: 'outwardTaxable31a', refPrefix: '3.1(a)', labelKey: 'outwardTaxable31a' },
  { key: 'zeroRated31b', refPrefix: '3.1(b)', labelKey: 'zeroRated31b' },
  { key: 'nilExempt31c', refPrefix: '3.1(c)', labelKey: 'nilExempt31c' },
  { key: 'inwardRcm31d', refPrefix: '3.1(d)', labelKey: 'inwardRcm31d' },
  { key: 'nonGst31e', refPrefix: '3.1(e)', labelKey: 'nonGst31e' },
];

interface Table4RowDef {
  key: keyof Gstr3bTable4;
  refPrefix: string;
  labelKey:
    | 'itc4A1ImportGoods'
    | 'itc4A2ImportServices'
    | 'itc4A3InwardRcm'
    | 'itc4A4Isd'
    | 'itc4A5AllOther'
    | 'itc4B1Rule38_42_43'
    | 'itc4B2Others'
    | 'itc4CNet'
    | 'itc4D1Sec17_5'
    | 'itc4D2Others';
  emphasize?: boolean;
}

const TABLE_4_ROWS: Table4RowDef[] = [
  { key: 'itc4A1ImportGoods', refPrefix: '4A(1)', labelKey: 'itc4A1ImportGoods' },
  { key: 'itc4A2ImportServices', refPrefix: '4A(2)', labelKey: 'itc4A2ImportServices' },
  { key: 'itc4A3InwardRcm', refPrefix: '4A(3)', labelKey: 'itc4A3InwardRcm' },
  { key: 'itc4A4Isd', refPrefix: '4A(4)', labelKey: 'itc4A4Isd' },
  { key: 'itc4A5AllOther', refPrefix: '4A(5)', labelKey: 'itc4A5AllOther' },
  { key: 'itc4B1Rule38_42_43', refPrefix: '4B(1)', labelKey: 'itc4B1Rule38_42_43' },
  { key: 'itc4B2Others', refPrefix: '4B(2)', labelKey: 'itc4B2Others' },
  { key: 'itc4CNet', refPrefix: '4C', labelKey: 'itc4CNet', emphasize: true },
  { key: 'itc4D1Sec17_5', refPrefix: '4D(1)', labelKey: 'itc4D1Sec17_5' },
  { key: 'itc4D2Others', refPrefix: '4D(2)', labelKey: 'itc4D2Others' },
];

function DualPaiseCell({
  ourPaise,
  portalPaise,
  hasPortal,
  ourLabel,
  portalLabel,
}: {
  ourPaise: number;
  portalPaise?: number;
  hasPortal: boolean;
  ourLabel: string;
  portalLabel: string;
}) {
  const delta = hasPortal && portalPaise !== undefined
    ? BigInt(ourPaise) - BigInt(portalPaise)
    : BigInt(0);
  const hasMismatch = hasPortal && portalPaise !== undefined && delta !== BigInt(0);

  return (
    <td className="px-3 py-3 text-right align-top font-mono text-xs whitespace-nowrap">
      <div className={hasMismatch ? 'font-semibold text-ink' : 'text-ink'}>
        {formatPaise(ourPaise)}
      </div>
      {hasPortal && portalPaise !== undefined ? (
        <div
          className={`mt-0.5 text-[11px] ${
            hasMismatch ? 'text-amber-800 font-semibold' : 'text-muted'
          }`}
        >
          {portalLabel}: {formatPaise(portalPaise)}
        </div>
      ) : (
        <div className="mt-0.5 text-[11px] text-muted">{ourLabel}</div>
      )}
    </td>
  );
}

export function AccountantGstr3bClient({
  clientId,
  clientName,
  clientGstin,
  clientScheme,
  clientStateCode,
  clientPhone,
  firmName = 'GST Saathi CA Practice',
  initialPeriod,
  initialRun,
  initialDiffs,
  initialPortalSummary,
  workingsCsv,
  workingsHtml,
  pmt06Csv,
  initialLang,
}: AccountantGstr3bClientProps) {
  const router = useRouter();
  const { language, setLanguage } = useTranslation();
  const activeLang: SupportedLanguage = initialLang ?? language;
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(activeLang);

  const dict = useMemo(() => getGstr3bDictionary(selectedLang), [selectedLang]);
  const t = dict.accountant;
  const rulesConfig = useMemo(() => getGstr3bRulesConfig(), []);

  const [run, setRun] = useState<Gstr3bRunRecord>(initialRun);
  const [diffs, setDiffs] = useState<Gstr3bDiffRow[]>(initialDiffs);
  const [portalSummary, setPortalSummary] = useState<Gstr3bPortalSummary | null>(
    initialPortalSummary
  );
  const [activeTab, setActiveTab] = useState<Gstr3bTabId>('computed_vs_portal');

  // Recompute & Simulation state
  const [isComputing, setIsComputing] = useState(false);
  const [simDaysLate, setSimDaysLate] = useState<number>(initialRun.computed.estimate.daysLate);
  const [simIsNil, setSimIsNil] = useState<boolean>(initialRun.computed.estimate.isNilReturn);

  // Import Portal JSON modal state
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  // Diff resolution state
  const [resolvingDiffId, setResolvingDiffId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [isSavingDiff, setIsSavingDiff] = useState(false);

  // Mark Ready / Filed state
  const [isMarkingReady, setIsMarkingReady] = useState(false);
  const [isMarkingFiled, setIsMarkingFiled] = useState(false);
  const [ackNote, setAckNote] = useState('');
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // WhatsApp feedback
  const [whatsappCopied, setWhatsappCopied] = useState(false);

  const periodOptions = useMemo(() => buildRecentPeriods(initialPeriod, 12), [initialPeriod]);

  const effectiveScheme: 'regular' | 'qrmp' =
    clientScheme === 'qrmp' ? 'qrmp' : 'regular';

  const dueDate = useMemo(
    () => getGstr3bDueDate(run.period, effectiveScheme, clientStateCode),
    [run.period, effectiveScheme, clientStateCode]
  );
  const dueDateLabel = useMemo(() => formatDueDateDisplay(dueDate), [dueDate]);
  const dueDateSlash = useMemo(() => formatDueDateSlash(dueDate), [dueDate]);

  const unresolvedDiffs = useMemo(
    () => diffs.filter((d) => !d.resolved),
    [diffs]
  );
  const resolvedDiffs = useMemo(
    () => diffs.filter((d) => d.resolved),
    [diffs]
  );

  const blockingFlags = useMemo(
    () => run.computed.blockers.filter((b) => b.severity === 'blocking'),
    [run.computed.blockers]
  );
  const warningFlags = useMemo(
    () => run.computed.blockers.filter((b) => b.severity === 'warning'),
    [run.computed.blockers]
  );

  const hasBlockersOrUnresolvedDiffs =
    blockingFlags.length > 0 || unresolvedDiffs.length > 0;

  // Table 4(A) total across 4A(1)..4A(5)
  const total4A = useMemo(() => {
    const t4 = run.computed.table4;
    return [
      t4.itc4A1ImportGoods,
      t4.itc4A2ImportServices,
      t4.itc4A3InwardRcm,
      t4.itc4A4Isd,
      t4.itc4A5AllOther,
    ].reduce(addTaxHeadsPaise, zeroTaxHeadsPaise());
  }, [run.computed.table4]);

  const total4B = useMemo(() => {
    const t4 = run.computed.table4;
    return addTaxHeadsPaise(t4.itc4B1Rule38_42_43, t4.itc4B2Others);
  }, [run.computed.table4]);

  const total4D = useMemo(() => {
    const t4 = run.computed.table4;
    return addTaxHeadsPaise(t4.itc4D1Sec17_5, t4.itc4D2Others);
  }, [run.computed.table4]);

  const whatsappDraft = useMemo(
    () =>
      buildGstr3bPaymentReminderDraft({
        lang: selectedLang,
        clientName,
        clientGstin,
        period: run.period,
        cashPayablePaise: run.computed.setoffPlan.totalPmt06CashPaise,
        dueDateLabel: dueDateSlash,
        phone: clientPhone ?? undefined,
      }),
    [
      selectedLang,
      clientName,
      clientGstin,
      run.period,
      run.computed.setoffPlan.totalPmt06CashPaise,
      dueDateSlash,
      clientPhone,
    ]
  );

  function handleLanguageSwitch(nextLang: SupportedLanguage) {
    setSelectedLang(nextLang);
    setLanguage(nextLang);
  }

  function handlePeriodChange(nextPeriod: string) {
    router.push(`/app/clients/${clientId}/gstr3b?period=${encodeURIComponent(nextPeriod)}`);
  }

  async function handleRecompute(overrideDaysLate?: number, overrideNil?: boolean) {
    setIsComputing(true);
    setBannerMessage(null);
    try {
      const res = await recomputeGstr3bRunAction({
        clientId,
        period: run.period,
        daysLate: overrideDaysLate ?? simDaysLate,
        isNilReturn: overrideNil ?? simIsNil,
      });
      if (!res.success || !res.data) {
        setBannerMessage({
          type: 'error',
          text: res.error || 'Could not recompute GSTR-3B run.',
        });
        return;
      }
      setRun(res.data);
      setSimDaysLate(res.data.computed.estimate.daysLate);
      setSimIsNil(res.data.computed.estimate.isNilReturn);
      router.refresh();
    } finally {
      setIsComputing(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRawJsonText(text);
      setImportError(null);
    } catch {
      setImportError(t.importModal.invalidJsonError);
    }
  }

  async function handleImportPortalJson(e: React.FormEvent) {
    e.preventDefault();
    setImportError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJsonText);
    } catch {
      setImportError(t.importModal.invalidJsonError);
      return;
    }

    setIsImporting(true);
    try {
      const res = await importPortalGstr3bAction({
        runId: run.id,
        rawJson: parsed,
        expectedVersion: run.version,
      });
      if (!res.success || !res.data) {
        setImportError(res.error || t.importModal.importError);
        return;
      }
      setRun(res.data.run);
      setPortalSummary(res.data.portal);
      setDiffs(res.data.diffs);
      setIsImportOpen(false);
      setActiveTab('computed_vs_portal');
      setBannerMessage({ type: 'success', text: t.importModal.importSuccess });
      router.refresh();
    } finally {
      setIsImporting(false);
    }
  }

  async function handleResolveDiff(diffId: string, resolved: boolean) {
    setIsSavingDiff(true);
    setBannerMessage(null);
    try {
      const res = await resolveGstr3bDiffAction({
        diffId,
        runId: run.id,
        resolved,
        resolutionNote: resolutionNote.trim() || undefined,
      });
      if (!res.success || !res.data) {
        setBannerMessage({
          type: 'error',
          text: res.error || 'Could not update diff resolution.',
        });
        return;
      }
      const updated = res.data;
      setDiffs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setResolvingDiffId(null);
      setResolutionNote('');
      router.refresh();
    } finally {
      setIsSavingDiff(false);
    }
  }

  async function handleMarkReady() {
    if (hasBlockersOrUnresolvedDiffs) return;
    setIsMarkingReady(true);
    setBannerMessage(null);
    try {
      const res = await markGstr3bReadyToFileAction({
        runId: run.id,
        expectedVersion: run.version,
      });
      if (!res.success || !res.data) {
        setBannerMessage({
          type: 'error',
          text: res.error || 'Could not mark run ready to file.',
        });
        return;
      }
      setRun(res.data);
      setBannerMessage({ type: 'success', text: t.tab4.markReadySuccess });
      router.refresh();
    } finally {
      setIsMarkingReady(false);
    }
  }

  async function handleMarkFiledManually() {
    setIsMarkingFiled(true);
    setBannerMessage(null);
    try {
      const res = await markGstr3bFiledManuallyAction({
        runId: run.id,
        arnOrAckNote: ackNote.trim() || undefined,
        expectedVersion: run.version,
      });
      if (!res.success || !res.data) {
        setBannerMessage({
          type: 'error',
          text: res.error || 'Could not mark run filed manually.',
        });
        return;
      }
      setRun(res.data);
      setAckNote('');
      router.refresh();
    } finally {
      setIsMarkingFiled(false);
    }
  }

  function handleDownloadWorkingsCsv() {
    triggerFileDownload(
      workingsCsv,
      `gstr3b-workings-${clientGstin}-${run.period}.csv`,
      'text/csv;charset=utf-8'
    );
  }

  function handleDownloadWorkingsHtml() {
    triggerFileDownload(
      workingsHtml,
      `gstr3b-workings-${clientGstin}-${run.period}.html`,
      'text/html;charset=utf-8'
    );
  }

  function handleDownloadPmt06Sheet() {
    triggerFileDownload(
      pmt06Csv,
      `pmt06-challan-${clientGstin}-${run.period}.csv`,
      'text/csv;charset=utf-8'
    );
  }

  async function handleCopyWhatsapp() {
    try {
      await navigator.clipboard.writeText(whatsappDraft.body);
      setWhatsappCopied(true);
      setTimeout(() => setWhatsappCopied(false), 2500);
    } catch {
      setBannerMessage({ type: 'error', text: 'Clipboard copy not available in this browser.' });
    }
  }

  const lockFlags = rulesConfig.rules.lock_flags;
  const table4LockText =
    lockFlags.table_4_manual_edit_removed === 'confirmed'
      ? t.locks.table4AutoConfirmed
      : lockFlags.table_4_manual_edit_removed === 'unconfirmed'
        ? t.locks.table4AutoUnconfirmed
        : t.locks.table4AutoEditable;

  const lock31Active = lockFlags.table_3_1_locked || lockFlags.table_3_2_locked;

  return (
    <div className="space-y-6">
      {/* Header & Controls Card */}
      <section className="rounded-xl border border-line bg-background p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl sm:text-2xl font-bold text-ink">{t.pageTitle}</h2>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${RUN_STATUS_CLASSES[run.status]}`}
              >
                {dict.statuses[run.status]}
              </span>
              <span className="inline-flex items-center rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-mono text-muted">
                {formatGstr3bMessage(t.runVersionLabel, { version: run.version })}
              </span>
            </div>
            <p className="text-sm text-muted max-w-3xl">{t.pageSubtitle}</p>
            <p className="text-xs text-muted">
              Due Date: <span className="font-semibold text-ink">{dueDateLabel}</span> (Day{' '}
              {effectiveScheme === 'qrmp'
                ? rulesConfig.rules.due_dates.qrmp_group_x_due_day
                : rulesConfig.rules.due_dates.monthly_due_day}
              )
            </p>
          </div>

          {/* Language Switcher (min-h-12) */}
          <div
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface p-1 self-start"
            role="group"
            aria-label="Language"
          >
            {(['en', 'hi', 'mr'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => handleLanguageSwitch(code)}
                aria-pressed={selectedLang === code}
                className={`min-h-12 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors ${
                  selectedLang === code
                    ? 'bg-ink text-surface'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {dict.languageName[code]}
              </button>
            ))}
          </div>
        </div>

        {/* Period selector + Primary Actions */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2 border-t border-line">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              <span>{t.periodLabel}</span>
              <select
                value={run.period}
                onChange={(e) => handlePeriodChange(e.target.value)}
                aria-label={t.periodLabel}
                className="min-h-12 rounded-lg border border-line bg-background px-3 py-2 text-sm font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {periodOptions.map((fp) => (
                  <option key={fp} value={fp}>
                    {formatPeriodOptionLabel(fp)}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => handleRecompute()}
              disabled={isComputing}
              className="min-h-12 inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-background transition-colors disabled:opacity-60"
            >
              {isComputing ? t.computingButton : t.computeButton}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setImportError(null);
              setIsImportOpen(true);
            }}
            className="min-h-12 inline-flex items-center justify-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors"
          >
            {t.importPortalButton}
          </button>
        </div>

        {/* Portal Lock Flags Badges (from rules.ts) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          {lock31Active && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <div className="font-semibold flex items-center gap-2">
                <span>🔒 {t.locks.table31LockedTitle}</span>
              </div>
              <p className="mt-1 text-amber-800">{t.locks.table31LockedBody}</p>
            </div>
          )}

          {lockFlags.table_4_auto_populated_from_ims && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
              <div className="font-semibold flex flex-wrap items-center gap-2">
                <span>⚙️ {t.locks.table4AutoTitle}</span>
                <span className="rounded bg-background/80 border border-blue-200 px-1.5 py-0.5 font-mono text-[11px]">
                  table_4_manual_edit_removed: {lockFlags.table_4_manual_edit_removed}
                </span>
              </div>
              <p className="mt-1 text-blue-800">{table4LockText}</p>
            </div>
          )}
        </div>
      </section>

      {bannerMessage && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            bannerMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {bannerMessage.text}
        </div>
      )}

      {/* 4 Workspace Tabs (min-h-12) */}
      <div
        role="tablist"
        aria-label="GSTR-3B Pre-Filing Sections"
        className="flex items-center gap-2 border-b border-line overflow-x-auto pb-px"
      >
        {(
          [
            { id: 'computed_vs_portal', label: t.tabs.computedVsPortal, badge: unresolvedDiffs.length || undefined },
            { id: 'itc_utilization', label: t.tabs.itcUtilization },
            { id: 'payment_plan', label: t.tabs.paymentPlan },
            {
              id: 'blockers',
              label: t.tabs.blockers,
              badge: blockingFlags.length + unresolvedDiffs.length || undefined,
            },
          ] as Array<{ id: Gstr3bTabId; label: string; badge?: number }>
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-12 inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                isActive
                  ? 'border-accent text-ink'
                  : 'border-transparent text-muted hover:text-ink hover:border-line'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-xs font-bold">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: Computed vs Portal                                             */}
      {/* ===================================================================== */}
      {activeTab === 'computed_vs_portal' && (
        <div className="space-y-6" role="tabpanel">
          {!portalSummary && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-amber-900">
                  {formatGstr3bMessage(t.tab1.noPortalImportTitle, { period: run.period })}
                </h3>
                <p className="text-xs text-amber-800 mt-0.5">{t.tab1.noPortalImportBody}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="min-h-12 shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors"
              >
                {t.importPortalButton}
              </button>
            </div>
          )}

          {/* Diffs Summary & Resolution Cards */}
          <section className="rounded-xl border border-line bg-background p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-ink">{t.tab1.diffsHeading}</h3>
              {portalSummary && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
                    {formatGstr3bMessage(t.tab1.unresolvedCount, { count: unresolvedDiffs.length })}
                  </span>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900">
                    {formatGstr3bMessage(t.tab1.resolvedCount, { count: resolvedDiffs.length })}
                  </span>
                </div>
              )}
            </div>

            {portalSummary && diffs.length === 0 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
                {t.tab1.noDiffsBanner}
              </div>
            )}

            {diffs.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface text-xs font-semibold text-muted">
                      <th className="px-3 py-3">{t.tab1.colTableRef}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.colOurPaise}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.colPortalPaise}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.colDelta}</th>
                      <th className="px-3 py-3">{t.tab1.colCategory}</th>
                      <th className="px-3 py-3">{t.tab1.colExplanation}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.colAction}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {diffs.map((diff) => {
                      const isEditing = resolvingDiffId === diff.id;
                      return (
                        <React.Fragment key={diff.id}>
                          <tr className="hover:bg-surface/40">
                            <td className="px-3 py-3 font-mono text-xs font-semibold text-ink whitespace-nowrap">
                              {diff.tableRef}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-ink whitespace-nowrap">
                              {formatPaise(diff.ourPaise)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-ink whitespace-nowrap">
                              {formatPaise(diff.portalPaise)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-amber-900 whitespace-nowrap">
                              {formatPaise(diff.deltaPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${DIFF_CATEGORY_CLASSES[diff.category]}`}
                              >
                                {dict.diffCategories[diff.category]}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-xs text-muted">
                              <div className="font-mono font-semibold text-ink">
                                {diff.explanationCode}
                              </div>
                              {diff.explanationDetail && (
                                <div className="mt-0.5 max-w-xs">{diff.explanationDetail}</div>
                              )}
                              {diff.resolved && diff.resolutionNote && (
                                <div className="mt-1 text-emerald-800 font-medium">
                                  Note: {diff.resolutionNote}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              {diff.resolved ? (
                                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                                  {t.tab1.resolvedBadge}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResolvingDiffId(diff.id);
                                    setResolutionNote(diff.resolutionNote ?? '');
                                  }}
                                  className="min-h-12 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-background transition-colors"
                                >
                                  {t.tab1.resolveButton}
                                </button>
                              )}
                            </td>
                          </tr>
                          {isEditing && (
                            <tr className="bg-surface/60">
                              <td colSpan={7} className="px-4 py-3">
                                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                                  <label className="flex-1 flex flex-col gap-1 text-xs font-semibold text-ink">
                                    <span>{t.tab1.resolutionNoteLabel}</span>
                                    <input
                                      type="text"
                                      value={resolutionNote}
                                      onChange={(e) => setResolutionNote(e.target.value)}
                                      placeholder={t.tab1.resolutionNotePlaceholder}
                                      className="min-h-12 rounded-lg border border-line bg-background px-3 py-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                    />
                                  </label>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleResolveDiff(diff.id, true)}
                                      disabled={isSavingDiff}
                                      className="min-h-12 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
                                    >
                                      {isSavingDiff
                                        ? t.tab1.savingResolution
                                        : t.tab1.saveResolution}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResolvingDiffId(null);
                                        setResolutionNote('');
                                      }}
                                      className="min-h-12 rounded-lg border border-line bg-background px-4 py-2 text-xs font-semibold text-ink hover:bg-surface"
                                    >
                                      {t.tab1.cancelResolution}
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Table 3.1 Side-by-Side */}
          <section className="rounded-xl border border-line bg-background overflow-hidden">
            <div className="border-b border-line bg-surface px-4 py-3">
              <h3 className="text-base font-semibold text-ink">{t.tab1.table31Heading}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                    <th className="px-3 py-3">{t.tab1.colParticulars}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colTaxable}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colIgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colCgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colSgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colCess}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {TABLE_31_ROWS.map((rowDef) => {
                    const ourRow: TaxLiabilityRowPaise = run.computed.table31[rowDef.key];
                    const portalRow: TaxLiabilityRowPaise | undefined =
                      portalSummary?.table31[rowDef.key];
                    const hasPortal = Boolean(portalRow);
                    return (
                      <tr key={rowDef.key} className="hover:bg-surface/30">
                        <td className="px-3 py-3 text-xs sm:text-sm font-medium text-ink min-w-[220px]">
                          {t.tab1.rows[rowDef.labelKey]}
                        </td>
                        <DualPaiseCell
                          ourPaise={ourRow.taxableValuePaise}
                          portalPaise={portalRow?.taxableValuePaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.igstPaise}
                          portalPaise={portalRow?.igstPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.cgstPaise}
                          portalPaise={portalRow?.cgstPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.sgstPaise}
                          portalPaise={portalRow?.sgstPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.cessPaise}
                          portalPaise={portalRow?.cessPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Table 3.2 Side-by-Side */}
          <section className="rounded-xl border border-line bg-background overflow-hidden">
            <div className="border-b border-line bg-surface px-4 py-3">
              <h3 className="text-base font-semibold text-ink">{t.tab1.table32Heading}</h3>
            </div>
            {run.computed.table32.length === 0 ? (
              <p className="p-4 text-sm text-muted">{t.tab1.noTable32Rows}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                      <th className="px-3 py-3">{t.tab1.posCol}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.unregTaxableCol}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.unregIgstCol}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.compTaxableCol}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.compIgstCol}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.uinTaxableCol}</th>
                      <th className="px-3 py-3 text-right">{t.tab1.uinIgstCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {run.computed.table32.map((row) => {
                      const portalRow = portalSummary?.table32.find(
                        (p) => p.placeOfSupply === row.placeOfSupply
                      );
                      const hasPortal = Boolean(portalSummary);
                      return (
                        <tr key={row.placeOfSupply} className="hover:bg-surface/30">
                          <td className="px-3 py-3 text-xs font-semibold text-ink whitespace-nowrap">
                            {row.placeOfSupply} — {row.placeOfSupplyName}
                          </td>
                          <DualPaiseCell
                            ourPaise={row.unregisteredTaxablePaise}
                            portalPaise={portalRow?.unregisteredTaxablePaise ?? 0}
                            hasPortal={hasPortal}
                            ourLabel={t.tab1.ourLabel}
                            portalLabel={t.tab1.portalLabel}
                          />
                          <DualPaiseCell
                            ourPaise={row.unregisteredIgstPaise}
                            portalPaise={portalRow?.unregisteredIgstPaise ?? 0}
                            hasPortal={hasPortal}
                            ourLabel={t.tab1.ourLabel}
                            portalLabel={t.tab1.portalLabel}
                          />
                          <DualPaiseCell
                            ourPaise={row.compositionTaxablePaise}
                            portalPaise={portalRow?.compositionTaxablePaise ?? 0}
                            hasPortal={hasPortal}
                            ourLabel={t.tab1.ourLabel}
                            portalLabel={t.tab1.portalLabel}
                          />
                          <DualPaiseCell
                            ourPaise={row.compositionIgstPaise}
                            portalPaise={portalRow?.compositionIgstPaise ?? 0}
                            hasPortal={hasPortal}
                            ourLabel={t.tab1.ourLabel}
                            portalLabel={t.tab1.portalLabel}
                          />
                          <DualPaiseCell
                            ourPaise={row.uinTaxablePaise}
                            portalPaise={portalRow?.uinTaxablePaise ?? 0}
                            hasPortal={hasPortal}
                            ourLabel={t.tab1.ourLabel}
                            portalLabel={t.tab1.portalLabel}
                          />
                          <DualPaiseCell
                            ourPaise={row.uinIgstPaise}
                            portalPaise={portalRow?.uinIgstPaise ?? 0}
                            hasPortal={hasPortal}
                            ourLabel={t.tab1.ourLabel}
                            portalLabel={t.tab1.portalLabel}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Table 4 Side-by-Side */}
          <section className="rounded-xl border border-line bg-background overflow-hidden">
            <div className="border-b border-line bg-surface px-4 py-3">
              <h3 className="text-base font-semibold text-ink">{t.tab1.table4Heading}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                    <th className="px-3 py-3">{t.tab1.colParticulars}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colIgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colCgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colSgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colCess}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {TABLE_4_ROWS.map((rowDef) => {
                    const ourRow: TaxHeadsPaise = run.computed.table4[rowDef.key];
                    const portalRow: TaxHeadsPaise | undefined =
                      portalSummary?.table4[rowDef.key];
                    const hasPortal = Boolean(portalRow);
                    return (
                      <tr
                        key={rowDef.key}
                        className={
                          rowDef.emphasize
                            ? 'bg-surface/60 font-semibold'
                            : 'hover:bg-surface/30'
                        }
                      >
                        <td className="px-3 py-3 text-xs sm:text-sm text-ink min-w-[240px]">
                          {t.tab1.rows[rowDef.labelKey]}
                        </td>
                        <DualPaiseCell
                          ourPaise={ourRow.igstPaise}
                          portalPaise={portalRow?.igstPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.cgstPaise}
                          portalPaise={portalRow?.cgstPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.sgstPaise}
                          portalPaise={portalRow?.sgstPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                        <DualPaiseCell
                          ourPaise={ourRow.cessPaise}
                          portalPaise={portalRow?.cessPaise}
                          hasPortal={hasPortal}
                          ourLabel={t.tab1.ourLabel}
                          portalLabel={t.tab1.portalLabel}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: ITC Utilization                                                */}
      {/* ===================================================================== */}
      {activeTab === 'itc_utilization' && (
        <div className="space-y-6" role="tabpanel">
          {/* ITC at Risk Card */}
          <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-amber-950">{t.tab2.itcAtRiskTitle}</h3>
              <p className="text-xs text-amber-900 mt-0.5">{t.tab2.itcAtRiskSubtitle}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-emerald-200 bg-background p-3.5">
                <div className="text-xs text-muted">{t.tab2.acceptedInvoices}</div>
                <div className="text-xl font-bold text-emerald-800 mt-1">
                  {run.computed.itcAtRisk.acceptedCount}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-background p-3.5">
                <div className="text-xs text-muted">{t.tab2.pendingInvoices}</div>
                <div className="text-xl font-bold text-amber-900 mt-1">
                  {run.computed.itcAtRisk.pendingCount}
                </div>
                <div className="text-xs font-mono text-amber-800 mt-1">
                  {t.tab2.pendingExcludedLabel}:{' '}
                  {formatPaise(sumTaxHeadsPaise(run.computed.itcAtRisk.pendingItcPaise))}
                </div>
              </div>
              <div className="rounded-lg border border-red-200 bg-background p-3.5">
                <div className="text-xs text-muted">{t.tab2.rejectedInvoices}</div>
                <div className="text-xl font-bold text-red-800 mt-1">
                  {run.computed.itcAtRisk.rejectedCount}
                </div>
                <div className="text-xs font-mono text-red-800 mt-1">
                  {t.tab2.rejectedExcludedLabel}:{' '}
                  {formatPaise(sumTaxHeadsPaise(run.computed.itcAtRisk.rejectedItcPaise))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 pt-1">
              <span>
                {t.tab2.ineligibleLabel}:{' '}
                <strong className="font-mono">
                  {formatPaise(sumTaxHeadsPaise(run.computed.itcAtRisk.ineligibleItcPaise))}
                </strong>
              </span>
              {run.computed.itcAtRisk.ruleCitations.length > 0 && (
                <span className="text-muted">
                  {run.computed.itcAtRisk.ruleCitations.join(' · ')}
                </span>
              )}
            </div>
          </section>

          {/* Table 4A / 4B / 4C / 4D Summary Breakdown */}
          <section className="rounded-xl border border-line bg-background overflow-hidden">
            <div className="border-b border-line bg-surface px-4 py-3">
              <h3 className="text-base font-semibold text-ink">{t.tab2.breakdownTitle}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                    <th className="px-3 py-3">{t.tab1.colParticulars}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colIgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colCgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colSgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab1.colCess}</th>
                    <th className="px-3 py-3 text-right">{t.tab3.totalRowLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[
                    { label: '4(A) Total ITC Available', heads: total4A },
                    { label: '4(B) Total ITC Reversed', heads: total4B },
                    { label: '4(C) Net ITC Available = 4(A) - 4(B)', heads: run.computed.table4.itc4CNet, bold: true },
                    { label: '4(D) Ineligible ITC (17(5) / 16(4))', heads: total4D },
                  ].map((item) => (
                    <tr
                      key={item.label}
                      className={item.bold ? 'bg-surface/60 font-semibold' : ''}
                    >
                      <td className="px-3 py-3 text-xs sm:text-sm text-ink">{item.label}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(item.heads.igstPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(item.heads.cgstPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(item.heads.sgstPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(item.heads.cessPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-ink">
                        {formatPaise(sumTaxHeadsPaise(item.heads))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Set-Off Order Allocation Matrix */}
          <section className="rounded-xl border border-line bg-background overflow-hidden">
            <div className="border-b border-line bg-surface px-4 py-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-ink">{t.tab2.setoffTitle}</h3>
                {!rulesConfig.rules.itc_setoff_order.allow_cgst_sgst_cross_use && (
                  <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-900">
                    {t.tab2.noCrossUseBadge}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted">
                {rulesConfig.rules.itc_setoff_order.steps
                  .map(
                    (s) =>
                      `${s.credit_head.toUpperCase()} → ${s.against_heads
                        .map((h) => h.toUpperCase())
                        .join('/')}`
                  )
                  .join(' · ')}{' '}
                ({rulesConfig.rules.itc_setoff_order.citation})
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                    <th className="px-3 py-3">{t.tab2.colHead}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colGrossLiability}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colPaidIgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colPaidCgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colPaidSgst}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colPaidCess}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colRcmCash}</th>
                    <th className="px-3 py-3 text-right">{t.tab2.colCashPayable}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {run.computed.setoffPlan.allocations.map((row) => (
                    <tr key={row.liabilityHead} className="hover:bg-surface/30">
                      <td className="px-3 py-3 text-xs font-bold uppercase text-ink">
                        {row.liabilityHead}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(row.grossLiabilityPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(row.paidViaIgstCreditPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(row.paidViaCgstCreditPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(row.paidViaSgstCreditPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(row.paidViaCessCreditPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-amber-900 font-medium">
                        {formatPaise(row.rcmCashLiabilityPaise)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-bold text-ink">
                        {formatPaise(row.cashPayableTaxPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Credit Ledger Summary */}
            <div className="border-t border-line bg-surface/40 p-4">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted mb-3">
                {t.tab2.creditSummaryTitle}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-line bg-background p-3">
                  <div className="text-muted">{t.tab2.openingCredit}</div>
                  <div className="text-base font-bold font-mono text-ink mt-1">
                    {formatPaise(sumTaxHeadsPaise(run.computed.setoffPlan.openingCreditPaise))}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-background p-3">
                  <div className="text-muted">{t.tab2.utilizedCredit}</div>
                  <div className="text-base font-bold font-mono text-emerald-800 mt-1">
                    {formatPaise(sumTaxHeadsPaise(run.computed.setoffPlan.utilizedCreditPaise))}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-background p-3">
                  <div className="text-muted">{t.tab2.closingCredit}</div>
                  <div className="text-base font-bold font-mono text-ink mt-1">
                    {formatPaise(sumTaxHeadsPaise(run.computed.setoffPlan.closingCreditPaise))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: Payment Plan (PMT-06)                                          */}
      {/* ===================================================================== */}
      {activeTab === 'payment_plan' && (
        <div className="space-y-6" role="tabpanel">
          {/* Cash Tax Payable per head */}
          <section className="rounded-xl border border-line bg-background p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-ink">{t.tab3.cashPayableTitle}</h3>
              <p className="text-xs text-muted mt-0.5">{t.tab3.cashPayableSubtitle}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { label: 'IGST', paise: run.computed.setoffPlan.cashTaxPayablePaise.igstPaise },
                  { label: 'CGST', paise: run.computed.setoffPlan.cashTaxPayablePaise.cgstPaise },
                  { label: 'SGST', paise: run.computed.setoffPlan.cashTaxPayablePaise.sgstPaise },
                  { label: 'Cess', paise: run.computed.setoffPlan.cashTaxPayablePaise.cessPaise },
                ] as const
              ).map((item) => (
                <div key={item.label} className="rounded-lg border border-line bg-surface p-3.5">
                  <div className="text-xs font-semibold text-muted">{item.label}</div>
                  <div className="text-lg font-bold font-mono text-ink mt-1">
                    {formatPaise(item.paise)}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Estimated Interest & Late Fee (portal value is final) */}
          <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-amber-950">{t.tab3.estimateCardTitle}</h3>
                <p className="text-xs text-amber-900 mt-0.5">{t.tab3.portalValueFinalNote}</p>
              </div>
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-background px-3 py-1 text-xs font-bold text-amber-900">
                {t.tab3.estimateBadge}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-amber-200 bg-background p-3.5">
                <div className="text-xs text-muted">{t.tab3.estimatedInterestLabel}</div>
                <div className="text-lg font-bold font-mono text-ink mt-1">
                  {formatPaise(sumTaxHeadsPaise(run.computed.estimate.interestPaise))}
                </div>
                <div className="text-[11px] text-muted mt-1">
                  Rate: {Number(rulesConfig.rules.interest.annual_rate_bps) / 100}% p.a.
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-background p-3.5">
                <div className="text-xs text-muted">{t.tab3.estimatedLateFeeLabel}</div>
                <div className="text-lg font-bold font-mono text-ink mt-1">
                  {formatPaise(sumTaxHeadsPaise(run.computed.estimate.lateFeePaise))}
                </div>
                <div className="text-[11px] text-muted mt-1">
                  {formatGstr3bMessage(t.tab3.daysLateLabel, {
                    days: run.computed.estimate.daysLate,
                  })}{' '}
                  ·{' '}
                  {run.computed.estimate.isNilReturn
                    ? t.tab3.nilReturnYes
                    : t.tab3.nilReturnNo}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-background p-3.5">
                <div className="text-xs text-muted">{t.tab3.totalEstimatedChargesLabel}</div>
                <div className="text-lg font-bold font-mono text-amber-900 mt-1">
                  {formatPaise(run.computed.estimate.totalEstimatedChargesPaise)}
                </div>
                <div className="text-[11px] text-muted mt-1">
                  {run.computed.estimate.citations.join(' · ')}
                </div>
              </div>
            </div>

            {/* Days Late Simulation Recompute Bar */}
            <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-amber-200">
              <label className="flex flex-col gap-1 text-xs font-semibold text-amber-950">
                <span>Days Late (Estimate Simulation)</span>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={simDaysLate}
                  onChange={(e) => setSimDaysLate(Math.max(0, Number(e.target.value) || 0))}
                  className="min-h-12 w-36 rounded-lg border border-amber-300 bg-background px-3 py-2 text-sm font-mono text-ink"
                />
              </label>
              <label className="min-h-12 inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-background px-3 py-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={simIsNil}
                  onChange={(e) => setSimIsNil(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>{t.tab3.nilReturnYes}</span>
              </label>
              <button
                type="button"
                disabled={isComputing}
                onClick={() => handleRecompute(simDaysLate, simIsNil)}
                className="min-h-12 rounded-lg border border-amber-300 bg-background px-4 py-2 text-xs font-semibold text-ink hover:bg-surface disabled:opacity-60"
              >
                {isComputing ? t.computingButton : t.computeButton}
              </button>
            </div>
          </section>

          {/* PMT-06 Challan Table */}
          <section className="rounded-xl border border-line bg-background overflow-hidden">
            <div className="border-b border-line bg-surface px-4 py-3">
              <h3 className="text-base font-semibold text-ink">{t.tab3.pmt06TableTitle}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                    <th className="px-3 py-3">{t.tab3.colChallanHead}</th>
                    <th className="px-3 py-3 text-right">{t.tab3.colTaxCash}</th>
                    <th className="px-3 py-3 text-right">{t.tab3.colEstInterest}</th>
                    <th className="px-3 py-3 text-right">{t.tab3.colEstLateFee}</th>
                    <th className="px-3 py-3 text-right">{t.tab3.colTotalChallan}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(
                    [
                      { key: 'igstPaise', label: 'IGST' },
                      { key: 'cgstPaise', label: 'CGST' },
                      { key: 'sgstPaise', label: 'SGST' },
                      { key: 'cessPaise', label: 'Cess' },
                    ] as const
                  ).map((h) => (
                    <tr key={h.key}>
                      <td className="px-3 py-3 text-xs font-bold text-ink">{h.label}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                        {formatPaise(run.computed.setoffPlan.cashTaxPayablePaise[h.key])}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-muted">
                        {formatPaise(run.computed.setoffPlan.estimatedInterestPaise[h.key])}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-muted">
                        {formatPaise(run.computed.setoffPlan.estimatedLateFeePaise[h.key])}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-bold text-ink">
                        {formatPaise(run.computed.setoffPlan.pmt06TotalPayablePaise[h.key])}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-surface font-bold">
                    <td className="px-3 py-3 text-xs text-ink">{t.tab3.totalRowLabel}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-ink">
                      {formatPaise(sumTaxHeadsPaise(run.computed.setoffPlan.cashTaxPayablePaise))}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-muted">
                      {formatPaise(
                        sumTaxHeadsPaise(run.computed.setoffPlan.estimatedInterestPaise)
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-muted">
                      {formatPaise(
                        sumTaxHeadsPaise(run.computed.setoffPlan.estimatedLateFeePaise)
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm text-accent">
                      {formatPaise(run.computed.setoffPlan.totalPmt06CashPaise)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Workings Exports & WhatsApp Reminder */}
          <section className="rounded-xl border border-line bg-background p-4 sm:p-5 space-y-4">
            <h3 className="text-base font-semibold text-ink">{t.tab3.actionsTitle}</h3>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadWorkingsCsv}
                className="min-h-12 inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-background transition-colors"
              >
                {t.tab3.downloadWorkingsCsv}
              </button>
              <button
                type="button"
                onClick={handleDownloadWorkingsHtml}
                className="min-h-12 inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-background transition-colors"
              >
                {t.tab3.downloadWorkingsHtml}
              </button>
              <button
                type="button"
                onClick={handleDownloadPmt06Sheet}
                className="min-h-12 inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-background transition-colors"
              >
                {t.tab3.downloadPmt06Sheet}
              </button>
              <button
                type="button"
                onClick={handleCopyWhatsapp}
                className="min-h-12 inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors"
              >
                {whatsappCopied ? t.tab3.whatsappCopied : t.tab3.copyWhatsapp}
              </button>
              <a
                href={whatsappDraft.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-12 inline-flex items-center justify-center rounded-lg border border-line bg-background px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface transition-colors"
              >
                {t.tab3.openWhatsapp}
              </a>
            </div>
            <div className="rounded-lg border border-line bg-surface p-3 text-xs text-muted">
              {whatsappDraft.body ||
                formatGstr3bMessage(t.tab3.whatsappTemplate, {
                  clientName,
                  period: run.period,
                  totalCash: formatPaise(run.computed.setoffPlan.totalPmt06CashPaise),
                  dueDate: dueDateLabel,
                  firmName,
                })}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: Blockers & Mark Ready to File (Manual)                         */}
      {/* ===================================================================== */}
      {activeTab === 'blockers' && (
        <div className="space-y-6" role="tabpanel">
          {/* Blocking Flags */}
          <section className="rounded-xl border border-line bg-background p-4 sm:p-5 space-y-3">
            <h3 className="text-base font-semibold text-ink">{t.tab4.blockingTitle}</h3>
            {blockingFlags.length === 0 && unresolvedDiffs.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
                {t.tab4.noBlocking}
              </div>
            ) : (
              <ul className="space-y-2.5">
                {unresolvedDiffs.map((d) => (
                  <li
                    key={`diff-blocker-${d.id}`}
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="inline-flex items-center rounded bg-background border border-red-200 px-2 py-0.5 text-xs font-bold text-red-800 mr-2">
                        {t.tab4.blockingBadge}
                      </span>
                      <span className="font-mono text-xs font-semibold">{d.tableRef}</span>:{' '}
                      {d.explanationDetail || d.explanationCode} ({formatPaise(d.deltaPaise)})
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('computed_vs_portal')}
                      className="min-h-12 shrink-0 rounded-lg border border-red-300 bg-background px-3 py-2 text-xs font-semibold text-red-900 hover:bg-surface"
                    >
                      {t.tab1.resolveButton}
                    </button>
                  </li>
                ))}
                {blockingFlags.map((flag, idx) => (
                  <li
                    key={`${flag.code}-${idx}`}
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded bg-background border border-red-200 px-2 py-0.5 text-xs font-bold text-red-800">
                        {t.tab4.blockingBadge}
                      </span>
                      <span className="font-mono text-xs font-semibold">{flag.code}</span>
                      {flag.tableRef && (
                        <span className="text-xs text-red-800">[{flag.tableRef}]</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm">{flag.message}</p>
                    {flag.citation && (
                      <p className="mt-0.5 text-xs text-red-800">{flag.citation}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Warnings */}
          <section className="rounded-xl border border-line bg-background p-4 sm:p-5 space-y-3">
            <h3 className="text-base font-semibold text-ink">{t.tab4.warningsTitle}</h3>
            {warningFlags.length === 0 ? (
              <p className="text-sm text-muted">{t.tab4.noWarnings}</p>
            ) : (
              <ul className="space-y-2.5">
                {warningFlags.map((flag, idx) => (
                  <li
                    key={`${flag.code}-${idx}`}
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded bg-background border border-amber-200 px-2 py-0.5 text-xs font-bold text-amber-800">
                        {t.tab4.warningBadge}
                      </span>
                      <span className="font-mono text-xs font-semibold">{flag.code}</span>
                      {flag.tableRef && (
                        <span className="text-xs text-amber-800">[{flag.tableRef}]</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm">{flag.message}</p>
                    {flag.citation && (
                      <p className="mt-0.5 text-xs text-amber-800">{flag.citation}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Mark Ready to File (Manual) Sign-off Card */}
          <section className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-ink">{t.tab4.markReadyTitle}</h3>
              <p className="text-xs text-muted">{t.tab4.markReadyBody}</p>
            </div>

            {hasBlockersOrUnresolvedDiffs && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                {formatGstr3bMessage(t.tab4.markReadyBlockedHint, {
                  diffs: unresolvedDiffs.length,
                  blockers: blockingFlags.length,
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {run.status === 'filed_manually' ? (
                <span className="min-h-12 inline-flex items-center rounded-lg border border-emerald-300 bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-900">
                  ✓ {t.tab4.alreadyFiledBadge}
                </span>
              ) : run.status === 'ready_to_file' ? (
                <div className="flex flex-wrap items-center gap-3 w-full">
                  <span className="min-h-12 inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900">
                    ✓ {t.tab4.alreadyReadyBadge}
                  </span>
                  <input
                    type="text"
                    value={ackNote}
                    onChange={(e) => setAckNote(e.target.value)}
                    placeholder="ARN / Portal Ack Note (optional)"
                    className="min-h-12 flex-1 min-w-[220px] rounded-lg border border-line bg-background px-3 py-2 text-sm text-ink"
                  />
                  <button
                    type="button"
                    disabled={isMarkingFiled}
                    onClick={handleMarkFiledManually}
                    className="min-h-12 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
                  >
                    {t.tab4.markFiledButton}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={hasBlockersOrUnresolvedDiffs || isMarkingReady}
                  onClick={handleMarkReady}
                  className="min-h-12 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isMarkingReady ? t.tab4.markingReadyButton : t.tab4.markReadyButton}
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* Import Portal JSON Modal                                              */}
      {/* ===================================================================== */}
      {isImportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-portal-json-title"
        >
          <form
            onSubmit={handleImportPortalJson}
            className="w-full max-w-2xl rounded-xl border border-line bg-background p-5 sm:p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto"
          >
            <div className="space-y-1">
              <h3 id="import-portal-json-title" className="text-lg font-bold text-ink">
                {t.importModal.title}
              </h3>
              <p className="text-xs sm:text-sm text-muted">{t.importModal.subtitle}</p>
              <p className="text-xs font-mono text-muted">
                {formatGstr3bMessage(t.importModal.adapterHint, {
                  version: rulesConfig.rules.portal_import_adapter.adapter_version,
                  keys: rulesConfig.rules.portal_import_adapter.required_top_level_keys.join(', '),
                })}
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-ink">
                {t.importModal.uploadFileLabel}
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="mt-1.5 block w-full min-h-12 rounded-lg border border-line bg-surface px-3 py-2.5 text-xs text-ink"
                />
              </label>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-ink">
                {t.importModal.pasteJsonLabel}
                <textarea
                  rows={8}
                  value={rawJsonText}
                  onChange={(e) => setRawJsonText(e.target.value)}
                  placeholder={t.importModal.pasteJsonPlaceholder}
                  required
                  className="mt-1.5 w-full rounded-lg border border-line bg-background p-3 font-mono text-xs text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>
            </div>

            {importError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                {importError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsImportOpen(false)}
                className="min-h-12 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-background"
              >
                {t.importModal.cancel}
              </button>
              <button
                type="submit"
                disabled={isImporting || rawJsonText.trim().length === 0}
                className="min-h-12 rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
              >
                {isImporting ? t.importModal.submitting : t.importModal.submit}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
