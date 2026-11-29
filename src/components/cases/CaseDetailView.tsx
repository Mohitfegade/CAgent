'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  CaseDetailData,
  CaseLanguage,
  DraftActionItem,
} from '@/lib/cases/types';
import {
  formatPeriodFp,
  formatRupeesPlain,
  buildWhatsAppShareUrl,
} from '@/lib/cases/types';
import {
  getCaseStateBadgeClasses,
  getCaseStateLabel,
} from '@/lib/cases/state-machine';
import { AgentTrace } from './AgentTrace';
import {
  generateDraft,
  approveDraft,
  markSent,
  closeCase,
  abandonCase,
  addCaseNote,
} from '@/lib/cases/actions';

export interface CaseDetailViewProps {
  data: CaseDetailData;
  clientId: string;
}

export function CaseDetailView({ data, clientId }: CaseDetailViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedLang, setSelectedLang] = useState<CaseLanguage>('en');
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Add note modal / input state
  const [noteText, setNoteText] = useState('');
  const [closeNoteText, setCloseNoteText] = useState('');
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showAbandonModal, setShowAbandonModal] = useState(false);

  const { caseItem, items, events, drafts, supplierPhone } = data;
  const stateBadge = getCaseStateBadgeClasses(caseItem.state);
  const stateLabel = getCaseStateLabel(caseItem.state);

  // Find draft matching active language
  const activeDraft: DraftActionItem | undefined = drafts.find(
    (d) => d.language === selectedLang
  );

  const clearMessages = () => {
    setActionError(null);
    setActionSuccess(null);
  };

  const handleGenerateDraft = (lang: CaseLanguage) => {
    clearMessages();
    startTransition(async () => {
      const res = await generateDraft(caseItem.id, lang);
      if (res.success) {
        setActionSuccess(`Generated new deterministic draft in ${lang.toUpperCase()}.`);
        router.refresh();
      } else {
        setActionError(res.error || 'Failed to generate draft.');
      }
    });
  };

  const handleApproveDraft = (draft: DraftActionItem) => {
    clearMessages();
    startTransition(async () => {
      const res = await approveDraft(draft.id, draft.payloadHash);
      if (res.success) {
        setActionSuccess('Draft approved! You can now copy or open WhatsApp to send.');
        router.refresh();
      } else {
        setActionError(res.error || 'Approval failed. Possible hash mismatch.');
      }
    });
  };

  const handleMarkSent = (draft: DraftActionItem) => {
    clearMessages();
    startTransition(async () => {
      const res = await markSent(draft.id);
      if (res.success) {
        setActionSuccess('Marked as sent! Follow-up scheduled for 3 days from now.');
        router.refresh();
      } else {
        setActionError(res.error || 'Failed to mark draft as sent.');
      }
    });
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;

    clearMessages();
    startTransition(async () => {
      const res = await addCaseNote(caseItem.id, noteText);
      if (res.success) {
        setNoteText('');
        setActionSuccess('Note added to audit trace.');
        router.refresh();
      } else {
        setActionError(res.error || 'Failed to add note.');
      }
    });
  };

  const handleCloseCase = () => {
    clearMessages();
    startTransition(async () => {
      const res = await closeCase(caseItem.id, closeNoteText);
      if (res.success) {
        setShowCloseModal(false);
        setActionSuccess('Case marked as resolved.');
        router.refresh();
      } else {
        setActionError(res.error || 'Failed to close case.');
      }
    });
  };

  const handleAbandonCase = () => {
    clearMessages();
    startTransition(async () => {
      const res = await abandonCase(caseItem.id, closeNoteText);
      if (res.success) {
        setShowAbandonModal(false);
        setActionSuccess('Case marked as abandoned.');
        router.refresh();
      } else {
        setActionError(res.error || 'Failed to abandon case.');
      }
    });
  };

  // WhatsApp share link
  const whatsAppUrl = activeDraft
    ? buildWhatsAppShareUrl(supplierPhone, activeDraft.body) ??
      `https://wa.me/?text=${encodeURIComponent(activeDraft.body)}`
    : null;

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted mb-1">
            <Link href={`/app/clients/${clientId}/cases`} className="hover:text-ink">
              ← Client Cases
            </Link>
            <span>/</span>
            <span className="font-mono">{caseItem.supplierGstin}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
              {caseItem.supplierName}
            </h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${stateBadge.bg} ${stateBadge.text} ${stateBadge.border}`}
            >
              {stateLabel}
            </span>
          </div>
          <p className="text-xs text-muted mt-1">
            Period:{' '}
            <strong className="text-ink font-semibold">
              {formatPeriodFp(caseItem.periodFp)}
            </strong>{' '}
            | Client: {caseItem.clientName} ({caseItem.clientGstin})
          </p>
        </div>

        {/* Financial Header Pill */}
        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs text-left sm:text-right">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Total ITC at Risk
          </div>
          <div className="text-2xl font-extrabold text-ink font-mono mt-0.5">
            ₹{formatRupeesPlain(caseItem.totalItcAtRisk)}
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            {items.length} affected invoice{items.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Global Feedback Banners */}
      {actionError && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs font-medium text-danger flex items-center justify-between">
          <span>✕ {actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="font-bold">
            ✕
          </button>
        </div>
      )}
      {actionSuccess && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>✓ {actionSuccess}</span>
          <button type="button" onClick={() => setActionSuccess(null)} className="font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Grid: Left Column (Discrepancy Invoices & Drafts) | Right Column (Timeline & Case Actions) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Grouped Invoices Card */}
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-ink flex items-center justify-between">
              <span>Discrepancy Invoices in Dispute</span>
              <span className="text-xs font-normal text-muted">
                {items.length} item{items.length === 1 ? '' : 's'}
              </span>
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-line text-muted font-medium">
                    <th className="py-2 pr-3">Invoice No</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3 text-right">Taxable</th>
                    <th className="py-2 pr-3 text-right">Tax</th>
                    <th className="py-2 pr-3">Discrepancy</th>
                    <th className="py-2 text-right">ITC at Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-subtle/50">
                      <td className="py-2.5 pr-3 font-semibold text-ink font-mono">
                        {item.invoiceNumber || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-muted">
                        {item.invoiceDate || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-ink">
                        ₹{item.taxableAmount != null ? formatRupeesPlain(item.taxableAmount) : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-ink">
                        ₹{item.taxAmount != null ? formatRupeesPlain(item.taxAmount) : '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[11px] font-medium border ${
                            item.matchPass === 'missing_in_2b'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {item.matchPass === 'missing_in_2b'
                            ? 'Missing in 2B'
                            : 'Tax Mismatch'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-ink">
                        ₹{item.itcAtRisk != null ? formatRupeesPlain(item.itcAtRisk) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Reminder Draft Generator & Human Approval Panel */}
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Deterministic Supplier Reminder
                </h2>
                <p className="text-xs text-muted">
                  A person approves every message before sending. Zero LLM hallucinations.
                </p>
              </div>

              {/* Language Selector */}
              <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-lg border border-line">
                {(
                  [
                    { code: 'en', label: 'English' },
                    { code: 'hi', label: 'हिंदी' },
                    { code: 'mr', label: 'मराठी' },
                  ] as const
                ).map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setSelectedLang(lang.code)}
                    className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                      selectedLang === lang.code
                        ? 'bg-surface text-ink shadow-2xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Draft Display or Generator Button */}
            {activeDraft ? (
              <div className="space-y-3">
                {/* Status Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-muted">Draft Status:</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border ${
                        activeDraft.status === 'draft_requires_approval'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : activeDraft.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-sky-50 text-sky-800 border-sky-200'
                      }`}
                    >
                      {activeDraft.status === 'draft_requires_approval'
                        ? 'Requires Approval'
                        : activeDraft.status === 'approved'
                          ? 'Approved by Staff'
                          : 'Marked as Sent'}
                    </span>
                  </div>

                  <span
                    className="font-mono text-[11px] text-muted truncate max-w-xs"
                    title={activeDraft.payloadHash}
                  >
                    SHA-256: {activeDraft.payloadHash.slice(0, 16)}...
                  </span>
                </div>

                {/* Draft Content Box */}
                <div className="relative">
                  <textarea
                    readOnly
                    value={activeDraft.body}
                    rows={12}
                    className="w-full rounded-lg border border-line bg-surface-subtle p-3 text-xs font-mono text-ink leading-relaxed resize-y focus:outline-hidden focus:ring-1 focus:ring-accent"
                    aria-label="Generated supplier reminder text preview"
                  />
                </div>

                {/* Action Bar based on draft status */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  {activeDraft.status === 'draft_requires_approval' ? (
                    <>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleGenerateDraft(selectedLang)}
                        className="min-h-[48px] px-4 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-muted hover:text-ink hover:bg-surface-subtle transition-colors"
                      >
                        Re-generate Draft
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleApproveDraft(activeDraft)}
                        className="min-h-[48px] px-6 py-2 rounded-lg bg-accent text-surface text-xs font-bold hover:bg-accent/90 shadow-2xs transition-colors flex items-center gap-2"
                      >
                        <span>✓</span>
                        <span>{isPending ? 'Verifying Hash...' : 'Approve Draft'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyText(activeDraft.body)}
                          className="min-h-[48px] px-4 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors inline-flex items-center gap-1.5"
                        >
                          <span>{copied ? '✓ Copied' : '📋 Copy Text'}</span>
                        </button>

                        {whatsAppUrl && (
                          <a
                            href={whatsAppUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[48px] px-4 py-2 rounded-lg border border-emerald-600 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors inline-flex items-center gap-1.5"
                          >
                            <span>💬</span>
                            <span>Open WhatsApp</span>
                          </a>
                        )}
                      </div>

                      {activeDraft.status === 'approved' && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleMarkSent(activeDraft)}
                          className="min-h-[48px] px-5 py-2 rounded-lg bg-sky-700 text-surface text-xs font-bold hover:bg-sky-800 shadow-2xs transition-colors flex items-center gap-1.5"
                        >
                          <span>📤</span>
                          <span>{isPending ? 'Updating...' : 'Mark as Sent (+3d)'}</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-line bg-surface-subtle p-8 text-center space-y-3">
                <p className="text-xs text-muted">
                  No reminder draft generated yet for{' '}
                  <strong className="text-ink uppercase">{selectedLang}</strong>.
                </p>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleGenerateDraft(selectedLang)}
                  className="min-h-[48px] px-5 py-2.5 rounded-lg bg-accent text-surface text-xs font-bold hover:bg-accent/90 shadow-2xs transition-colors inline-flex items-center gap-2"
                >
                  <span>✨</span>
                  <span>
                    {isPending
                      ? 'Generating & Verifying...'
                      : `Generate Draft in ${selectedLang.toUpperCase()}`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Case Lifecycle Actions & AgentTrace Timeline */}
        <div className="lg:col-span-5 space-y-6">
          {/* Quick Case Lifecycle Control */}
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-ink">Case Actions</h3>

            {/* Note addition form */}
            <form onSubmit={handleAddNote} className="space-y-2">
              <label htmlFor="case-note-input" className="block text-xs font-medium text-muted">
                Add Audit Note / Call Log:
              </label>
              <div className="flex gap-2">
                <input
                  id="case-note-input"
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="e.g. Spoke with vendor, filing GSTR-1 on Friday..."
                  className="flex-1 min-h-[48px] px-3 rounded-lg border border-line bg-surface-subtle text-xs text-ink focus:outline-hidden focus:ring-1 focus:ring-accent"
                />
                <button
                  type="submit"
                  disabled={isPending || !noteText.trim()}
                  className="min-h-[48px] px-4 rounded-lg bg-surface border border-line text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50 transition-colors"
                >
                  Add
                </button>
              </div>
            </form>

            {/* Close / Abandon Actions */}
            {caseItem.state !== 'resolved' && caseItem.state !== 'abandoned' && (
              <div className="border-t border-line pt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCloseModal(true)}
                  className="min-h-[48px] flex-1 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                >
                  ✓ Close as Resolved
                </button>
                <button
                  type="button"
                  onClick={() => setShowAbandonModal(true)}
                  className="min-h-[48px] px-3 py-2 rounded-lg bg-surface border border-line text-xs font-semibold text-muted hover:text-ink hover:bg-surface-subtle transition-colors"
                >
                  Abandon
                </button>
              </div>
            )}

            {/* Close Modal Inline */}
            {showCloseModal && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50/50 p-3 space-y-2 text-xs">
                <p className="font-semibold text-emerald-900">Resolve Dispute Case:</p>
                <input
                  type="text"
                  value={closeNoteText}
                  onChange={(e) => setCloseNoteText(e.target.value)}
                  placeholder="Optional resolution note (e.g. Reconciled in Nov 2B)"
                  className="w-full min-h-[40px] px-2 rounded border border-emerald-200 bg-surface text-ink text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleCloseCase}
                    className="min-h-[40px] px-3 rounded bg-emerald-700 text-surface font-bold text-xs"
                  >
                    Confirm Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCloseModal(false)}
                    className="min-h-[40px] px-2 text-muted"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Abandon Modal Inline */}
            {showAbandonModal && (
              <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 space-y-2 text-xs">
                <p className="font-semibold text-slate-900">Abandon Dispute Case:</p>
                <input
                  type="text"
                  value={closeNoteText}
                  onChange={(e) => setCloseNoteText(e.target.value)}
                  placeholder="Reason for abandoning (e.g. Vendor untraceable)"
                  className="w-full min-h-[40px] px-2 rounded border border-slate-300 bg-surface text-ink text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleAbandonCase}
                    className="min-h-[40px] px-3 rounded bg-slate-700 text-surface font-bold text-xs"
                  >
                    Confirm Abandon
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAbandonModal(false)}
                    className="min-h-[40px] px-2 text-muted"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mounted Agent Execution & Audit Trace */}
          <AgentTrace
            events={events}
            currentState={caseItem.state}
            nextActionAt={caseItem.nextActionAt}
            latestDraftStatus={activeDraft?.status ?? null}
          />
        </div>
      </div>
    </div>
  );
}
