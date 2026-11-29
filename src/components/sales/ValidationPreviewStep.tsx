'use client';

import React from 'react';
import type { SalesParseResult } from '@/lib/sales/import-csv';
import { SalesErrorList } from './SalesErrorList';
import { SalesPreviewTable } from './SalesPreviewTable';

interface ValidationPreviewStepProps {
  parseResult: SalesParseResult;
  isImporting: boolean;
  importError?: string | null;
  onBack: () => void;
  onImport: () => void;
}

export function ValidationPreviewStep({
  parseResult,
  isImporting,
  importError,
  onBack,
  onImport,
}: ValidationPreviewStepProps) {
  const { summary, errors, rows, validRows, invalidRows } = parseResult;
  const hasErrors = invalidRows.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h3 className="text-base font-semibold text-ink">Step 3: Validation & Preview</h3>
          <p className="text-xs text-muted mt-0.5">
            Review parsed invoices, calculated tax splits, and validation checks before importing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold bg-surface border border-line text-ink">
            {validRows.length} Valid
          </span>
          {hasErrors && (
            <span className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold bg-surface border border-line text-ink">
              {invalidRows.length} Issues
            </span>
          )}
        </div>
      </div>

      {importError && (
        <div
          role="alert"
          className="p-3 text-xs rounded-lg border border-line bg-surface text-ink"
        >
          {importError}
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg border border-line bg-surface">
          <div className="text-[11px] text-muted">Total Invoices</div>
          <div className="text-base font-bold text-ink mt-0.5">{summary.totalRows}</div>
          <div className="text-[10px] text-muted mt-0.5">
            {summary.intraStateCount} intra-state, {summary.interStateCount} inter-state
          </div>
        </div>

        <div className="p-3 rounded-lg border border-line bg-surface">
          <div className="text-[11px] text-muted">Net Taxable Value</div>
          <div className="text-base font-bold text-ink mt-0.5">
            ₹{summary.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-muted mt-0.5">Before GST calculation</div>
        </div>

        <div className="p-3 rounded-lg border border-line bg-surface">
          <div className="text-[11px] text-muted">Output Tax (GST)</div>
          <div className="text-base font-bold text-ink mt-0.5">
            ₹{summary.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-muted mt-0.5">
            CGST ₹{summary.totalCgst.toFixed(0)} | SGST ₹{summary.totalSgst.toFixed(0)} | IGST ₹{summary.totalIgst.toFixed(0)}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-line bg-surface">
          <div className="text-[11px] text-muted">Total Gross Value</div>
          <div className="text-base font-bold text-ink mt-0.5">
            ₹{summary.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-muted mt-0.5">
            {summary.creditNotesCount > 0 ? `${summary.creditNotesCount} credit note(s)` : 'No credit notes'}
          </div>
        </div>
      </div>

      {/* Errors / Warnings List */}
      {hasErrors && <SalesErrorList errors={errors} />}

      {/* Invoices Preview Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-ink">Inward Records Preview ({rows.length})</h4>
          <span className="text-[11px] text-muted">
            Taxes split automatically per Section 16 & POS rules
          </span>
        </div>
        <SalesPreviewTable rows={rows} />
      </div>

      {/* Navigation & Action Buttons */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          disabled={isImporting}
          className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 text-xs font-semibold rounded-lg border border-line bg-surface text-ink hover:bg-background transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          ← Adjust Mapping
        </button>

        <button
          type="button"
          onClick={onImport}
          disabled={isImporting || validRows.length === 0 || hasErrors}
          className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          {isImporting
            ? 'Importing Invoices...'
            : hasErrors
              ? 'Fix Errors to Import'
              : `Import ${validRows.length} Sales Invoices →`}
        </button>
      </div>
    </div>
  );
}
