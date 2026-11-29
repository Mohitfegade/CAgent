'use client';

import React from 'react';
import type { ParsedSalesRow } from '@/lib/sales/import-csv';

interface SalesPreviewTableProps {
  rows: ParsedSalesRow[];
}

export function SalesPreviewTable({ rows }: SalesPreviewTableProps) {
  if (rows.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted border border-line rounded-lg bg-surface">
        No sales invoice rows to preview.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-line rounded-lg bg-surface">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="bg-background border-b border-line text-muted font-medium">
          <tr>
            <th className="py-3 px-3">Row</th>
            <th className="py-3 px-3">Status</th>
            <th className="py-3 px-3">Invoice No</th>
            <th className="py-3 px-3">Date</th>
            <th className="py-3 px-3">Buyer (GSTIN / Name)</th>
            <th className="py-3 px-3">POS</th>
            <th className="py-3 px-3">Type</th>
            <th className="py-3 px-3 text-right">Taxable</th>
            <th className="py-3 px-3 text-right">Rate</th>
            <th className="py-3 px-3 text-right">CGST</th>
            <th className="py-3 px-3 text-right">SGST</th>
            <th className="py-3 px-3 text-right">IGST</th>
            <th className="py-3 px-3 text-right">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => {
            const isInvalid = !row.isValid;
            const isCreditNote = row.docType === 'credit_note';

            return (
              <tr
                key={row.rowNumber}
                className={isInvalid ? 'bg-background/80' : 'hover:bg-background/40 transition-colors'}
              >
                <td className="py-2.5 px-3 font-mono text-muted">{row.rowNumber}</td>
                <td className="py-2.5 px-3">
                  {row.isValid ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border border-line text-ink bg-background">
                      Valid
                    </span>
                  ) : (
                    <span
                      title={row.errors.join('; ')}
                      className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border border-line text-ink bg-surface underline decoration-dotted"
                    >
                      Error ({row.errors.length})
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-3 font-mono font-medium text-ink">
                  {row.invoiceNo || '—'}
                </td>
                <td className="py-2.5 px-3 text-muted whitespace-nowrap">
                  {row.invoiceDate || '—'}
                </td>
                <td className="py-2.5 px-3 max-w-[200px] truncate">
                  {row.buyerGstin ? (
                    <div>
                      <div className="font-mono text-ink">{row.buyerGstin}</div>
                      <div className="text-[11px] text-muted truncate">{row.buyerName || 'B2B Party'}</div>
                    </div>
                  ) : (
                    <div>
                      <span className="text-muted">B2C Consumer</span>
                      {row.buyerName && <div className="text-[11px] text-ink truncate">{row.buyerName}</div>}
                    </div>
                  )}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  {row.placeOfSupply ? (
                    <div>
                      <span className="font-mono font-medium text-ink">{row.placeOfSupply}</span>{' '}
                      <span className="text-muted">({row.placeOfSupplyName})</span>
                      <div className="text-[10px] text-muted">
                        {row.isIntraState ? 'Intra-State' : 'Inter-State'}
                      </div>
                    </div>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap text-muted">
                  {isCreditNote ? 'Credit Note' : 'Tax Invoice'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-ink">
                  {isCreditNote && '-'}₹{row.taxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-muted">
                  {row.taxRate}%
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-ink">
                  {row.cgst > 0 ? `₹${row.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-ink">
                  {row.sgst > 0 ? `₹${row.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-ink">
                  {row.igst > 0 ? `₹${row.igst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-semibold text-ink">
                  {isCreditNote && '-'}₹{row.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
