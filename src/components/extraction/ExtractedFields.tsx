import React from 'react';
import { formatINR } from '@/lib/money';

export interface ExtractedFieldsProps {
  supplier?: {
    name?: string | null;
    gstin?: string | null;
    address?: string | null;
  } | null;
  invoice?: {
    invoiceNo?: string | null;
    invoiceDate?: string | null;
    placeOfSupply?: string | null;
    taxableValue?: number | null;
    cgst?: number | null;
    sgst?: number | null;
    igst?: number | null;
    cess?: number | null;
    roundOff?: number | null;
    total?: number | null;
    periodFp?: string | null;
  } | null;
  /** Optional field extraction confidences keyed by path (e.g. 'supplier_gstin', 'invoice_no') */
  fieldConfidences?: Record<string, number>;
  /** Optional container class name */
  className?: string;
}

/**
 * Formats YYYY-MM-DD or standard date string into readable DD MMM YYYY.
 */
function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch {
    return dateStr;
  }
}

/**
 * ExtractedFields renders read-only invoice headers, supplier identity,
 * and statutory tax totals extracted from a purchase bill.
 *
 * Rules:
 * - STRICTLY READ-ONLY (no edit controls, no approve button).
 * - Semantic DL / DT / DD structures.
 * - Currency formatted cleanly using formatINR.
 * - Strict light theme design tokens (ZERO hardcoded hex values).
 */
export function ExtractedFields({
  supplier,
  invoice,
  fieldConfidences,
  className = '',
}: ExtractedFieldsProps) {
  const taxableValue = invoice?.taxableValue ?? 0;
  const cgst = invoice?.cgst ?? 0;
  const sgst = invoice?.sgst ?? 0;
  const igst = invoice?.igst ?? 0;
  const cess = invoice?.cess ?? 0;
  const roundOff = invoice?.roundOff ?? 0;
  const grandTotal = invoice?.total ?? 0;

  return (
    <div className={`space-y-6 ${className}`.trim()}>
      {/* 1. Supplier Details Card */}
      <section
        aria-labelledby="supplier-details-heading"
        className="rounded-xl border border-line bg-surface p-5 space-y-4"
      >
        <div className="border-b border-line pb-2 flex items-center justify-between">
          <h3
            id="supplier-details-heading"
            className="text-base font-bold text-ink"
          >
            Supplier Details
          </h3>
          {fieldConfidences?.['supplier_gstin'] !== undefined && (
            <span className="text-xs text-muted font-mono">
              {Math.round(fieldConfidences['supplier_gstin'] * 100)}% conf
            </span>
          )}
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs font-semibold text-muted uppercase tracking-wider">
              Legal / Trade Name
            </dt>
            <dd className="mt-1 font-semibold text-ink break-words">
              {supplier?.name || '—'}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold text-muted uppercase tracking-wider">
              Supplier GSTIN
            </dt>
            <dd className="mt-1 font-mono font-semibold text-ink">
              {supplier?.gstin ? (
                <span className="px-2 py-0.5 rounded bg-background border border-line">
                  {supplier.gstin}
                </span>
              ) : (
                '—'
              )}
            </dd>
          </div>

          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-muted uppercase tracking-wider">
              Billing Address
            </dt>
            <dd className="mt-1 text-ink break-words text-sm">
              {supplier?.address || '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* 2. Invoice Details Card */}
      <section
        aria-labelledby="invoice-details-heading"
        className="rounded-xl border border-line bg-surface p-5 space-y-4"
      >
        <div className="border-b border-line pb-2">
          <h3
            id="invoice-details-heading"
            className="text-base font-bold text-ink"
          >
            Invoice Details
          </h3>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs font-semibold text-muted uppercase tracking-wider">
              Invoice Serial No
            </dt>
            <dd className="mt-1 font-mono font-semibold text-ink break-words">
              {invoice?.invoiceNo || '—'}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold text-muted uppercase tracking-wider">
              Invoice Date
            </dt>
            <dd className="mt-1 font-medium text-ink">
              {formatDate(invoice?.invoiceDate)}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold text-muted uppercase tracking-wider">
              Place of Supply
            </dt>
            <dd className="mt-1 font-medium text-ink">
              {invoice?.placeOfSupply ? `State Code ${invoice.placeOfSupply}` : '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* 3. Tax & Totals Card */}
      <section
        aria-labelledby="tax-totals-heading"
        className="rounded-xl border border-line bg-surface p-5 space-y-4"
      >
        <div className="border-b border-line pb-2">
          <h3 id="tax-totals-heading" className="text-base font-bold text-ink">
            Tax & Totals Summary
          </h3>
        </div>

        <dl className="divide-y divide-line text-sm">
          <div className="py-2.5 flex items-center justify-between">
            <dt className="text-muted">Taxable Value</dt>
            <dd className="font-semibold text-ink font-mono">
              {formatINR(taxableValue)}
            </dd>
          </div>

          {cgst > 0 && (
            <div className="py-2 flex items-center justify-between">
              <dt className="text-muted">Central GST (CGST)</dt>
              <dd className="font-medium text-ink font-mono">{formatINR(cgst)}</dd>
            </div>
          )}

          {sgst > 0 && (
            <div className="py-2 flex items-center justify-between">
              <dt className="text-muted">State GST (SGST)</dt>
              <dd className="font-medium text-ink font-mono">{formatINR(sgst)}</dd>
            </div>
          )}

          {igst > 0 && (
            <div className="py-2 flex items-center justify-between">
              <dt className="text-muted">Integrated GST (IGST)</dt>
              <dd className="font-medium text-ink font-mono">{formatINR(igst)}</dd>
            </div>
          )}

          {cess > 0 && (
            <div className="py-2 flex items-center justify-between">
              <dt className="text-muted">Cess</dt>
              <dd className="font-medium text-ink font-mono">{formatINR(cess)}</dd>
            </div>
          )}

          {roundOff !== 0 && (
            <div className="py-2 flex items-center justify-between">
              <dt className="text-muted">Round Off</dt>
              <dd className="font-medium text-ink font-mono">
                {roundOff > 0 ? `+${formatINR(roundOff)}` : formatINR(roundOff)}
              </dd>
            </div>
          )}

          <div className="pt-3 pb-1 flex items-center justify-between text-base font-bold text-ink">
            <dt>Grand Total</dt>
            <dd className="font-mono text-lg">{formatINR(grandTotal)}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

export default ExtractedFields;
