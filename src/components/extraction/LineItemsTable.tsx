import React from 'react';
import { formatINR } from '@/lib/money';

export interface LineItem {
  id?: string;
  lineNo: number;
  description: string;
  hsn?: string | null;
  qty: number;
  unit: string;
  unitPrice: number;
  taxableValue: number;
  taxRate: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
  total: number;
}

export interface LineItemsTableProps {
  items: LineItem[];
  className?: string;
}

/**
 * LineItemsTable renders extracted purchase invoice line items.
 *
 * Rules:
 * - Mobile-first responsive:
 *   - Desktop (>= 768px): Structured table with horizontal scroll.
 *   - Mobile (< 768px): Responsive stacked cards.
 * - Currency formatted cleanly using formatINR.
 * - Strict light theme design tokens (ZERO hardcoded hex values).
 */
export function LineItemsTable({ items = [], className = '' }: LineItemsTableProps) {
  if (!items || items.length === 0) {
    return (
      <div
        className={`p-6 rounded-xl border border-line bg-surface text-center ${className}`.trim()}
      >
        <p className="text-sm font-medium text-muted">
          No line items extracted from this bill.
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`.trim()}>
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-ink flex items-center gap-2">
          <span>Line Items</span>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface border border-line text-ink">
            {items.length}
          </span>
        </h3>
      </div>

      {/* Desktop Table View (>= 768px) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-line bg-background">
        <table className="w-full text-left text-sm text-ink divide-y divide-line">
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted font-semibold">
            <tr>
              <th scope="col" className="px-3.5 py-3 text-center w-10">
                #
              </th>
              <th scope="col" className="px-4 py-3 min-w-[180px]">
                Description
              </th>
              <th scope="col" className="px-3 py-3 font-mono text-center">
                HSN/SAC
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Qty
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Unit Price
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Taxable
              </th>
              <th scope="col" className="px-3 py-3 text-center">
                Rate
              </th>
              <th scope="col" className="px-4 py-3 text-right font-bold">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((item, idx) => (
              <tr
                key={item.id ?? `line-${item.lineNo || idx + 1}`}
                className="hover:bg-surface/50 transition-colors"
              >
                <td className="px-3.5 py-3 text-center text-xs font-mono text-muted">
                  {item.lineNo || idx + 1}
                </td>
                <td className="px-4 py-3 font-medium text-ink max-w-[280px]">
                  <span className="break-words line-clamp-2" title={item.description}>
                    {item.description || '—'}
                  </span>
                </td>
                <td className="px-3 py-3 text-center font-mono text-xs text-muted">
                  {item.hsn ? (
                    <span className="px-1.5 py-0.5 rounded bg-surface border border-line">
                      {item.hsn}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs whitespace-nowrap">
                  {item.qty} {item.unit || ''}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs whitespace-nowrap text-muted">
                  {formatINR(item.unitPrice)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs whitespace-nowrap font-medium">
                  {formatINR(item.taxableValue)}
                </td>
                <td className="px-3 py-3 text-center font-mono text-xs whitespace-nowrap">
                  <span className="px-1.5 py-0.5 rounded bg-surface border border-line font-medium">
                    {item.taxRate}%
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm font-bold whitespace-nowrap text-ink">
                  {formatINR(item.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Card View (< 768px) */}
      <div className="block md:hidden space-y-3">
        {items.map((item, idx) => (
          <div
            key={item.id ?? `line-card-${item.lineNo || idx + 1}`}
            className="p-4 rounded-xl border border-line bg-surface space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-background border border-line text-muted">
                  #{item.lineNo || idx + 1}
                </span>
                {item.hsn && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-background border border-line text-muted">
                    HSN: {item.hsn}
                  </span>
                )}
              </div>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-background border border-line text-ink">
                {item.taxRate}% GST
              </span>
            </div>

            <p className="text-sm font-semibold text-ink break-words">
              {item.description || '—'}
            </p>

            <dl className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-line">
              <div>
                <dt className="text-muted">Quantity</dt>
                <dd className="font-mono font-medium text-ink mt-0.5">
                  {item.qty} {item.unit || ''}
                </dd>
              </div>

              <div>
                <dt className="text-muted">Unit Price</dt>
                <dd className="font-mono text-muted mt-0.5">
                  {formatINR(item.unitPrice)}
                </dd>
              </div>

              <div>
                <dt className="text-muted">Taxable</dt>
                <dd className="font-mono font-medium text-ink mt-0.5">
                  {formatINR(item.taxableValue)}
                </dd>
              </div>

              <div>
                <dt className="text-muted font-bold text-ink">Line Total</dt>
                <dd className="font-mono font-bold text-ink mt-0.5">
                  {formatINR(item.total)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}

export default LineItemsTable;
