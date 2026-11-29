'use client';

import React from 'react';
import type { SalesImportSummary } from '@/lib/sales/import-csv';

interface ImportConfirmationStepProps {
  insertedCount: number;
  summary: SalesImportSummary;
  onReset: () => void;
  onViewRegister: () => void;
}

export function ImportConfirmationStep({
  insertedCount,
  summary,
  onReset,
  onViewRegister,
}: ImportConfirmationStepProps) {
  return (
    <div className="space-y-6">
      <div className="border border-line rounded-lg p-6 bg-surface space-y-4">
        <div className="space-y-1">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-background border border-line text-ink">
            Import Completed
          </span>
          <h3 className="text-lg font-bold text-ink mt-2">
            Successfully imported {insertedCount} sales invoices
          </h3>
          <p className="text-xs text-muted">
            Inward records have been verified, taxes calculated, and registered under this client&apos;s sales ledger.
          </p>
        </div>

        {/* Totals Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3 rounded-lg border border-line bg-background">
            <div className="text-[11px] text-muted">Invoices Recorded</div>
            <div className="text-base font-bold text-ink mt-0.5">{insertedCount}</div>
            <div className="text-[10px] text-muted mt-0.5">
              {summary.intraStateCount} intra-state, {summary.interStateCount} inter-state
            </div>
          </div>

          <div className="p-3 rounded-lg border border-line bg-background">
            <div className="text-[11px] text-muted">Taxable Sales</div>
            <div className="text-base font-bold text-ink mt-0.5">
              ₹{summary.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-muted mt-0.5">Excludes credit notes</div>
          </div>

          <div className="p-3 rounded-lg border border-line bg-background">
            <div className="text-[11px] text-muted">Output Tax (GST)</div>
            <div className="text-base font-bold text-ink mt-0.5">
              ₹{summary.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-muted mt-0.5">
              CGST ₹{summary.totalCgst.toFixed(0)} | SGST ₹{summary.totalSgst.toFixed(0)} | IGST ₹{summary.totalIgst.toFixed(0)}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-line bg-background">
            <div className="text-[11px] text-muted">Total Invoice Value</div>
            <div className="text-base font-bold text-ink mt-0.5">
              ₹{summary.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-muted mt-0.5">
              {summary.creditNotesCount > 0 ? `${summary.creditNotesCount} credit note(s)` : 'Gross sales total'}
            </div>
          </div>
        </div>
      </div>

      {/* Primary Actions */}
      <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onReset}
          className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 text-xs font-semibold rounded-lg border border-line bg-surface text-ink hover:bg-background transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          Import Another CSV File
        </button>
        <button
          type="button"
          onClick={onViewRegister}
          className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          View Sales Register Invoices →
        </button>
      </div>
    </div>
  );
}
