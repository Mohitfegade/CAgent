'use client';

import React, { useState, useMemo } from 'react';
import type { SalesInvoiceListItem } from '@/lib/sales/queries';

interface SalesInvoiceListProps {
  invoices: SalesInvoiceListItem[];
  onOpenImport: () => void;
}

export function SalesInvoiceList({ invoices, onOpenImport }: SalesInvoiceListProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'invoice' | 'credit_note' | 'b2b' | 'b2c'>('all');

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      // Type filter
      if (typeFilter === 'invoice' && inv.docType === 'credit_note') return false;
      if (typeFilter === 'credit_note' && inv.docType !== 'credit_note') return false;
      if (typeFilter === 'b2b' && !inv.buyerGstin) return false;
      if (typeFilter === 'b2c' && inv.buyerGstin) return false;

      // Search filter
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        (inv.buyerName && inv.buyerName.toLowerCase().includes(q)) ||
        (inv.buyerGstin && inv.buyerGstin.toLowerCase().includes(q)) ||
        inv.placeOfSupply.includes(q) ||
        inv.placeOfSupplyName.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, typeFilter]);

  if (invoices.length === 0) {
    return (
      <div className="border border-line rounded-lg p-8 text-center bg-surface space-y-4">
        <div className="max-w-md mx-auto space-y-2">
          <h3 className="text-base font-semibold text-ink">No Sales Invoices Recorded</h3>
          <p className="text-xs text-muted">
            Import your outward sales registers from CSV to automatically calculate GST liabilities, verify party GSTINs, and prepare GSTR-1 summaries.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenImport}
          className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent"
        >
          Import Sales CSV File →
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex-1 max-w-sm">
          <label htmlFor="sales-search" className="sr-only">
            Search sales invoices
          </label>
          <input
            id="sales-search"
            type="search"
            placeholder="Search invoice no, party, or GSTIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full text-xs py-2 px-3 rounded-lg border border-line bg-surface text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <label htmlFor="sales-filter" className="sr-only">
            Filter invoices
          </label>
          <select
            id="sales-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
            className="text-xs font-medium py-2 px-3 rounded-lg border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[44px]"
          >
            <option value="all">All Records ({invoices.length})</option>
            <option value="b2b">B2B Supplies</option>
            <option value="b2c">B2C Supplies</option>
            <option value="credit_note">Credit Notes</option>
          </select>

          <button
            type="button"
            onClick={onOpenImport}
            className="whitespace-nowrap inline-flex items-center justify-center min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus-visible:ring-2 focus-visible:ring-accent"
          >
            + Import CSV
          </button>
        </div>
      </div>

      {/* Invoices Data Table */}
      <div className="overflow-x-auto border border-line rounded-lg bg-surface">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-background border-b border-line text-muted font-medium">
            <tr>
              <th className="py-3 px-3">Invoice No</th>
              <th className="py-3 px-3">Date</th>
              <th className="py-3 px-3">Buyer (GSTIN / Name)</th>
              <th className="py-3 px-3">POS</th>
              <th className="py-3 px-3">Type</th>
              <th className="py-3 px-3 text-right">Taxable</th>
              <th className="py-3 px-3 text-right">CGST</th>
              <th className="py-3 px-3 text-right">SGST</th>
              <th className="py-3 px-3 text-right">IGST</th>
              <th className="py-3 px-3 text-right">Total</th>
              <th className="py-3 px-3 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map((inv) => {
              const isCN = inv.docType === 'credit_note';
              return (
                <tr key={inv.id} className="hover:bg-background/40 transition-colors">
                  <td className="py-2.5 px-3 font-mono font-medium text-ink">
                    {inv.invoiceNo}
                  </td>
                  <td className="py-2.5 px-3 text-muted whitespace-nowrap">
                    {inv.invoiceDate}
                  </td>
                  <td className="py-2.5 px-3 max-w-[200px] truncate">
                    {inv.buyerGstin ? (
                      <div>
                        <div className="font-mono text-ink">{inv.buyerGstin}</div>
                        <div className="text-[11px] text-muted truncate">{inv.buyerName || 'B2B Party'}</div>
                      </div>
                    ) : (
                      <div>
                        <span className="text-muted">B2C Consumer</span>
                        {inv.buyerName && <div className="text-[11px] text-ink truncate">{inv.buyerName}</div>}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="font-mono font-medium text-ink">{inv.placeOfSupply}</span>{' '}
                    <span className="text-muted">({inv.placeOfSupplyName})</span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-muted">
                    {isCN ? 'Credit Note' : 'Tax Invoice'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-ink">
                    {isCN && '-'}₹{inv.taxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-ink">
                    {inv.cgst > 0 ? `₹${inv.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-ink">
                    {inv.sgst > 0 ? `₹${inv.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-ink">
                    {inv.igst > 0 ? `₹${inv.igst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-ink">
                    {isCN && '-'}₹{inv.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border border-line bg-background text-ink">
                      {inv.status === 'approved' ? 'Approved' : 'Draft'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
