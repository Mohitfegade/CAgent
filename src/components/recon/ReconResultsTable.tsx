'use client';

import React, { useState } from 'react';
import { formatRupees } from '@/lib/recon/itc-risk';
import { DecisionButtons } from './DecisionButtons';
import type { UserDecision } from '@/lib/domain/reconciliation';

export interface ReconItemDetail {
  id: string;
  status: string;
  match_pass: number | null;
  diff_taxable: number;
  diff_tax: number;
  itc_at_risk: number;
  ims_suggestion: string;
  suggestion_reason: string | null;
  pending_deadline: string | null;
  user_decision: string;
  user_notes: string | null;
  diffs?: {
    taxable_diff?: number;
    total_tax_diff?: number;
    cgst_diff?: number;
    sgst_diff?: number;
    igst_diff?: number;
  };
  invoices?: {
    id: string;
    invoice_no: string;
    invoice_date: string;
    taxable_value: number;
    total: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    suppliers?: {
      id: string;
      gstin: string;
      name: string | null;
    } | null;
  } | null;
  gstr2b_records?: {
    id: string;
    doc_no: string;
    doc_date: string;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    supplier_gstin: string;
    supplier_name: string | null;
    is_credit_note: boolean;
    section: string;
  } | null;
}

export interface ReconResultsTableProps {
  items: ReconItemDetail[];
}

export function ReconResultsTable({ items }: ReconResultsTableProps) {
  const [filter, setFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredItems = items.filter((item) => {
    // 1. Status Filter
    if (filter === 'itc_risk' && item.itc_at_risk <= 0) return false;
    if (filter === 'missing_2b' && item.status !== 'missing_in_2b') return false;
    if (filter === 'missing_books' && item.status !== 'missing_in_books') return false;
    if (filter === 'mismatch' && item.status !== 'mismatch') return false;
    if (filter === 'matched' && item.status !== 'matched' && item.status !== 'fuzzy_match' && item.status !== 'period_shift') return false;

    // 2. Search
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const invNo = item.invoices?.invoice_no?.toLowerCase() || '';
      const docNo = item.gstr2b_records?.doc_no?.toLowerCase() || '';
      const supGstin = (item.invoices?.suppliers?.gstin || item.gstr2b_records?.supplier_gstin || '').toLowerCase();
      const supName = (item.invoices?.suppliers?.name || item.gstr2b_records?.supplier_name || '').toLowerCase();
      return invNo.includes(q) || docNo.includes(q) || supGstin.includes(q) || supName.includes(q);
    }
    return true;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'matched':
        return { text: 'Matched', cls: 'bg-accent/10 text-accent border-accent/25' };
      case 'fuzzy_match':
        return { text: 'Fuzzy Matched', cls: 'bg-accent/10 text-accent border-accent/25' };
      case 'period_shift':
        return { text: 'Period Shift', cls: 'bg-accent/10 text-accent border-accent/25' };
      case 'mismatch':
        return { text: 'Discrepancy', cls: 'bg-warn/15 text-warn border-warn/30' };
      case 'missing_in_2b':
        return { text: 'Missing in GSTR-2B', cls: 'bg-danger/10 text-danger border-danger/25' };
      case 'missing_in_books':
        return { text: 'Missing in Books', cls: 'bg-warn/15 text-warn border-warn/30' };
      default:
        return { text: status, cls: 'bg-surface-subtle text-muted border-line' };
    }
  };

  const getSuggestionBadge = (sug: string) => {
    switch (sug) {
      case 'accept':
        return { text: 'Accept', cls: 'bg-accent text-surface' };
      case 'reject':
        return { text: 'Reject', cls: 'bg-danger text-surface' };
      case 'pending':
        return { text: 'Pending', cls: 'bg-warn text-surface' };
      default:
        return { text: 'None', cls: 'bg-muted/20 text-muted' };
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All (${items.length})` },
            { id: 'itc_risk', label: `ITC at Risk (${items.filter((i) => i.itc_at_risk > 0).length})` },
            { id: 'missing_2b', label: `Missing in 2B (${items.filter((i) => i.status === 'missing_in_2b').length})` },
            { id: 'mismatch', label: `Discrepancies (${items.filter((i) => i.status === 'mismatch').length})` },
            { id: 'missing_books', label: `Missing in Books (${items.filter((i) => i.status === 'missing_in_books').length})` },
            { id: 'matched', label: `Matched (${items.filter((i) => i.status === 'matched' || i.status === 'fuzzy_match' || i.status === 'period_shift').length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[48px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                filter === tab.id
                  ? 'bg-accent/15 border-accent text-accent font-semibold'
                  : 'bg-surface border-line text-ink hover:bg-surface-subtle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-64">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search invoice or vendor..."
            className="w-full min-h-[48px] px-3 rounded-lg bg-surface border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:ring-2 focus:ring-accent"
          />
        </div>
      </div>

      {/* Empty State */}
      {filteredItems.length === 0 && (
        <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-ink">No matching records found</p>
          <p className="text-xs text-muted">
            Try adjusting your search criteria or filter tags.
          </p>
        </div>
      )}

      {/* Desktop Data Grid */}
      <div className="hidden md:block rounded-xl border border-line bg-surface overflow-hidden shadow-xs">
        <table className="w-full text-left text-xs divide-y divide-line">
          <thead className="bg-surface-subtle font-semibold text-ink uppercase tracking-wider text-2xs">
            <tr>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Invoice / 2B Document</th>
              <th className="py-3 px-4">Supplier</th>
              <th className="py-3 px-4 text-right">Books Tax</th>
              <th className="py-3 px-4 text-right">GSTR-2B Tax</th>
              <th className="py-3 px-4 text-right">Difference</th>
              <th className="py-3 px-4 text-center">IMS Suggestion</th>
              <th className="py-3 px-4 text-right">Accountant Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filteredItems.map((item) => {
              const statusBadge = getStatusBadge(item.status);
              const sugBadge = getSuggestionBadge(item.ims_suggestion);

              const invNo = item.invoices?.invoice_no || item.gstr2b_records?.doc_no || '—';
              const invDate = item.invoices?.invoice_date || item.gstr2b_records?.doc_date || '—';
              const supName =
                item.invoices?.suppliers?.name ||
                item.gstr2b_records?.supplier_name ||
                'Unknown Supplier';
              const supGstin =
                item.invoices?.suppliers?.gstin || item.gstr2b_records?.supplier_gstin || '—';

              const booksTax = item.invoices
                ? item.invoices.cgst + item.invoices.sgst + item.invoices.igst + item.invoices.cess
                : 0;
              const gstr2bTax = item.gstr2b_records
                ? item.gstr2b_records.cgst + item.gstr2b_records.sgst + item.gstr2b_records.igst + item.gstr2b_records.cess
                : 0;

              return (
                <tr key={item.id} className="hover:bg-surface-subtle/50 transition-colors">
                  <td className="py-3 px-4 align-top">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold border ${statusBadge.cls}`}>
                      {statusBadge.text}
                    </span>
                    {item.itc_at_risk > 0 && (
                      <div className="mt-1 font-mono font-semibold text-danger text-2xs">
                        ₹{item.itc_at_risk.toFixed(2)} at risk
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-4 align-top">
                    <div className="font-mono font-semibold text-ink">{invNo}</div>
                    <div className="text-2xs text-muted">{invDate}</div>
                    {item.gstr2b_records?.is_credit_note && (
                      <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-warn/15 text-warn font-semibold text-3xs">
                        Credit Note
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-4 align-top max-w-[180px]">
                    <div className="font-medium text-ink truncate">{supName}</div>
                    <div className="font-mono text-2xs text-muted">{supGstin}</div>
                  </td>

                  <td className="py-3 px-4 align-top text-right font-mono">
                    {item.invoices ? formatRupees(booksTax) : '—'}
                  </td>

                  <td className="py-3 px-4 align-top text-right font-mono">
                    {item.gstr2b_records ? formatRupees(gstr2bTax) : '—'}
                  </td>

                  <td className="py-3 px-4 align-top text-right">
                    {item.diff_tax !== 0 ? (
                      <span className="font-mono font-semibold text-warn">
                        {item.diff_tax > 0 ? `+${formatRupees(item.diff_tax)}` : formatRupees(item.diff_tax)}
                      </span>
                    ) : (
                      <span className="text-muted font-mono">₹0.00</span>
                    )}
                  </td>

                  <td className="py-3 px-4 align-top text-center">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${sugBadge.cls}`}>
                      {sugBadge.text}
                    </span>
                    {item.suggestion_reason && (
                      <p className="mt-1 text-3xs text-muted max-w-[200px] text-left leading-tight">
                        {item.suggestion_reason}
                      </p>
                    )}
                  </td>

                  <td className="py-3 px-4 align-top text-right">
                    <DecisionButtons
                      resultId={item.id}
                      currentDecision={item.user_decision as UserDecision}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards View */}
      <div className="md:hidden space-y-3">
        {filteredItems.map((item) => {
          const statusBadge = getStatusBadge(item.status);
          const sugBadge = getSuggestionBadge(item.ims_suggestion);
          const invNo = item.invoices?.invoice_no || item.gstr2b_records?.doc_no || '—';
          const invDate = item.invoices?.invoice_date || item.gstr2b_records?.doc_date || '—';
          const supName =
            item.invoices?.suppliers?.name ||
            item.gstr2b_records?.supplier_name ||
            'Unknown Supplier';
          const supGstin =
            item.invoices?.suppliers?.gstin || item.gstr2b_records?.supplier_gstin || '—';

          const booksTax = item.invoices
            ? item.invoices.cgst + item.invoices.sgst + item.invoices.igst + item.invoices.cess
            : 0;
          const gstr2bTax = item.gstr2b_records
            ? item.gstr2b_records.cgst + item.gstr2b_records.sgst + item.gstr2b_records.igst + item.gstr2b_records.cess
            : 0;

          return (
            <div
              key={item.id}
              className="rounded-xl border border-line bg-surface p-4 space-y-3 shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadge.cls}`}>
                  {statusBadge.text}
                </span>
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${sugBadge.cls}`}>
                  Suggest: {sugBadge.text}
                </span>
              </div>

              <div>
                <div className="font-mono text-base font-bold text-ink">{invNo}</div>
                <div className="text-xs text-muted">{invDate} • {supName}</div>
                <div className="font-mono text-xs text-muted">{supGstin}</div>
              </div>

              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-surface-subtle text-xs font-mono">
                <div>
                  <div className="text-2xs text-muted">Books Tax</div>
                  <div className="font-semibold text-ink">{item.invoices ? formatRupees(booksTax) : '—'}</div>
                </div>
                <div>
                  <div className="text-2xs text-muted">2B Tax</div>
                  <div className="font-semibold text-ink">{item.gstr2b_records ? formatRupees(gstr2bTax) : '—'}</div>
                </div>
                <div>
                  <div className="text-2xs text-muted">Difference</div>
                  <div className="font-semibold text-warn">{formatRupees(item.diff_tax)}</div>
                </div>
              </div>

              {item.itc_at_risk > 0 && (
                <div className="text-xs font-semibold text-danger">
                  ITC at risk: {formatRupees(item.itc_at_risk)}
                </div>
              )}

              {item.suggestion_reason && (
                <p className="text-xs text-muted leading-relaxed">
                  {item.suggestion_reason}
                </p>
              )}

              <div className="pt-2 border-t border-line">
                <DecisionButtons
                  resultId={item.id}
                  currentDecision={item.user_decision as UserDecision}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
