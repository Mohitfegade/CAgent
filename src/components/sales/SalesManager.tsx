'use client';

import React, { useState } from 'react';
import type { SalesInvoiceListItem, SalesSummaryMetrics } from '@/lib/sales/queries';
import { SalesImportWizard } from './SalesImportWizard';
import { SalesInvoiceList } from './SalesInvoiceList';

interface SalesManagerProps {
  clientId: string;
  clientGstin: string;
  initialInvoices: SalesInvoiceListItem[];
  summary: SalesSummaryMetrics;
}

export function SalesManager({
  clientId,
  clientGstin,
  initialInvoices,
  summary,
}: SalesManagerProps) {
  const [showImportWizard, setShowImportWizard] = useState(initialInvoices.length === 0);
  const [invoices, setInvoices] = useState<SalesInvoiceListItem[]>(initialInvoices);

  return (
    <div className="space-y-6">
      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">Outward Invoices</div>
          <div className="text-xl font-bold text-ink mt-1">
            {summary.totalInvoicesCount}
          </div>
          <div className="text-[11px] text-muted mt-1">
            {summary.b2bCount} B2B · {summary.b2cCount} B2C
          </div>
        </div>

        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">Net Taxable Turnover</div>
          <div className="text-xl font-bold text-ink mt-1">
            ₹{summary.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-muted mt-1">
            Net of credit notes
          </div>
        </div>

        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">Output GST Liability</div>
          <div className="text-xl font-bold text-ink mt-1">
            ₹{summary.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-muted mt-1">
            CGST ₹{summary.totalCgst.toFixed(0)} · SGST ₹{summary.totalSgst.toFixed(0)} · IGST ₹{summary.totalIgst.toFixed(0)}
          </div>
        </div>

        <div className="p-4 rounded-lg border border-line bg-surface">
          <div className="text-xs text-muted">Gross Outward Value</div>
          <div className="text-xl font-bold text-ink mt-1">
            ₹{summary.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-muted mt-1">
            {summary.creditNotesCount > 0
              ? `${summary.creditNotesCount} credit note(s) deducted`
              : 'Zero credit notes'}
          </div>
        </div>
      </div>

      {/* Main View: Stepped Import Wizard or Invoices List */}
      {showImportWizard ? (
        <SalesImportWizard
          clientId={clientId}
          clientGstin={clientGstin}
          onSuccess={() => {
            // Can stay on confirmation step in wizard
          }}
          onCancel={() => setShowImportWizard(false)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-line pb-4">
            <div>
              <h3 className="text-base font-semibold text-ink">Outward Sales Register</h3>
              <p className="text-xs text-muted mt-0.5">
                All sales invoices and credit notes ready for GSTR-1 preparation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowImportWizard(true)}
              className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent"
            >
              + Import Sales CSV
            </button>
          </div>

          <SalesInvoiceList
            invoices={invoices}
            onOpenImport={() => setShowImportWizard(true)}
          />
        </div>
      )}
    </div>
  );
}
