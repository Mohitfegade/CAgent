'use client';

import React from 'react';
import { formatINR } from '@/lib/money';
import { PLAUSIBLE_GST_RATES } from '@/lib/extraction/thresholds';

export interface ReviewLineItem {
  id?: string;
  lineNo: number;
  description: string;
  hsn?: string | null;
  qty?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  taxableValue: number;
  taxRate: number; // e.g. 18 for 18%
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
}

export interface LineItemsSummary {
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  grandTotal: number;
  itemCount: number;
}

export interface LineItemsEditorProps {
  /** Array of line items */
  items: ReviewLineItem[];
  /** Callback triggered whenever items or calculations change */
  onChange: (items: ReviewLineItem[], summary: LineItemsSummary) => void;
  /** Whether transaction is inter-state (IGST) or intra-state (CGST + SGST) */
  isInterState?: boolean;
  /** Whether editing is disabled */
  disabled?: boolean;
  /** Optional container class name */
  className?: string;
}

/**
 * Computes statutory summary totals across all invoice lines.
 */
export function computeLineItemsSummary(items: ReviewLineItem[]): LineItemsSummary {
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCess = 0;

  for (const item of items) {
    totalTaxable += Number(item.taxableValue) || 0;
    totalCgst += Number(item.cgst) || 0;
    totalSgst += Number(item.sgst) || 0;
    totalIgst += Number(item.igst) || 0;
    totalCess += Number(item.cess) || 0;
  }

  totalTaxable = Math.round(totalTaxable * 100) / 100;
  totalCgst = Math.round(totalCgst * 100) / 100;
  totalSgst = Math.round(totalSgst * 100) / 100;
  totalIgst = Math.round(totalIgst * 100) / 100;
  totalCess = Math.round(totalCess * 100) / 100;
  const grandTotal =
    Math.round(
      (totalTaxable + totalCgst + totalSgst + totalIgst + totalCess) * 100
    ) / 100;

  return {
    totalTaxable,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    grandTotal,
    itemCount: items.length,
  };
}

/**
 * Recalculates statutory GST taxes and line total for a single item.
 */
function recalculateLine(
  line: ReviewLineItem,
  isInterState: boolean
): ReviewLineItem {
  const taxableValue = Math.round((Number(line.taxableValue) || 0) * 100) / 100;
  const taxRate = Number(line.taxRate) || 0;
  const cess = Math.round((Number(line.cess) || 0) * 100) / 100;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (isInterState) {
    igst = Math.round(((taxableValue * taxRate) / 100) * 100) / 100;
    cgst = 0;
    sgst = 0;
  } else {
    const halfRate = taxRate / 2;
    cgst = Math.round(((taxableValue * halfRate) / 100) * 100) / 100;
    sgst = Math.round(((taxableValue * halfRate) / 100) * 100) / 100;
    igst = 0;
  }

  const total =
    Math.round((taxableValue + cgst + sgst + igst + cess) * 100) / 100;

  return {
    ...line,
    taxableValue,
    taxRate,
    cgst,
    sgst,
    igst,
    cess,
    total,
  };
}

/**
 * LineItemsEditor provides an interactive editor for invoice line items.
 *
 * Rules:
 * - Automatically recalculates line taxes and line total on change, and updates parent totals.
 * - Columns: Line #, Description, HSN/SAC, Qty, Unit, Unit Price, Taxable Value, GST Rate %, CGST, SGST, IGST, Cess, Total.
 * - Add item and Remove item buttons with minimum 48px tap targets.
 * - Responsive horizontal scroll on desktop, stacked card editor on small screens (< 768px).
 * - Minimum 48px tap targets on all buttons and inputs.
 * - Strictly semantic design tokens (ZERO hardcoded hex codes).
 */
export function LineItemsEditor({
  items = [],
  onChange,
  isInterState: propIsInterState,
  disabled = false,
  className = '',
}: LineItemsEditorProps) {
  // Infer inter-state if not explicitly provided: if any item has IGST > 0 and 0 CGST/SGST
  const effectiveIsInterState =
    propIsInterState !== undefined
      ? propIsInterState
      : items.some((it) => (it.igst ?? 0) > 0 && (it.cgst ?? 0) === 0);

  const summary = computeLineItemsSummary(items);

  const handleUpdateItem = (
    index: number,
    field: keyof ReviewLineItem,
    rawVal: string | number
  ) => {
    if (disabled) return;

    const updated = items.map((item, idx) => {
      if (idx !== index) return item;

      const nextItem = { ...item };

      if (field === 'description') {
        nextItem.description = String(rawVal);
      } else if (field === 'hsn') {
        nextItem.hsn = String(rawVal);
      } else if (field === 'unit') {
        nextItem.unit = String(rawVal);
      } else if (field === 'qty') {
        const qtyNum = rawVal === '' ? null : Number(rawVal);
        nextItem.qty = qtyNum;
        if (
          qtyNum !== null &&
          nextItem.unitPrice !== null &&
          nextItem.unitPrice !== undefined
        ) {
          nextItem.taxableValue =
            Math.round(qtyNum * Number(nextItem.unitPrice) * 100) / 100;
        }
      } else if (field === 'unitPrice') {
        const priceNum = rawVal === '' ? null : Number(rawVal);
        nextItem.unitPrice = priceNum;
        if (
          priceNum !== null &&
          nextItem.qty !== null &&
          nextItem.qty !== undefined
        ) {
          nextItem.taxableValue =
            Math.round(Number(nextItem.qty) * priceNum * 100) / 100;
        }
      } else if (field === 'taxableValue') {
        nextItem.taxableValue = Number(rawVal) || 0;
      } else if (field === 'taxRate') {
        nextItem.taxRate = Number(rawVal) || 0;
      } else if (field === 'cess') {
        nextItem.cess = Number(rawVal) || 0;
      }

      return recalculateLine(nextItem, effectiveIsInterState);
    });

    const newSummary = computeLineItemsSummary(updated);
    onChange(updated, newSummary);
  };

  const handleAddItem = () => {
    if (disabled) return;

    const nextLineNo = items.length + 1;
    const defaultRate = 18;
    const newLine: ReviewLineItem = {
      id: `line-${Date.now()}-${nextLineNo}`,
      lineNo: nextLineNo,
      description: '',
      hsn: '',
      qty: 1,
      unit: 'NOS',
      unitPrice: 0,
      taxableValue: 0,
      taxRate: defaultRate,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      total: 0,
    };

    const updated = [...items, recalculateLine(newLine, effectiveIsInterState)];
    const newSummary = computeLineItemsSummary(updated);
    onChange(updated, newSummary);
  };

  const handleRemoveItem = (index: number) => {
    if (disabled) return;

    const filtered = items.filter((_, idx) => idx !== index);
    // Re-index line numbers
    const updated = filtered.map((line, idx) => ({
      ...line,
      lineNo: idx + 1,
    }));
    const newSummary = computeLineItemsSummary(updated);
    onChange(updated, newSummary);
  };

  return (
    <div
      id="field-line_items"
      data-testid="line-items-editor"
      className={`space-y-4 ${className}`.trim()}
    >
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-line pb-3">
        <div>
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <span>Line Items</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface border border-line text-ink">
              {items.length} {items.length === 1 ? 'item' : 'items'}
            </span>
          </h3>
          <p className="text-xs text-muted mt-0.5">
            {effectiveIsInterState
              ? 'Inter-State Supply (IGST applied)'
              : 'Intra-State Supply (CGST + SGST split 50/50)'}
          </p>
        </div>

        {/* Add Item Button (Top Desktop Shortcut) */}
        <button
          type="button"
          onClick={handleAddItem}
          disabled={disabled}
          className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          aria-label="Add new invoice line item"
        >
          <span className="text-lg font-bold mr-1.5 leading-none" aria-hidden="true">
            +
          </span>
          <span>Add Item</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="p-8 rounded-xl border border-line bg-surface text-center space-y-3">
          <p className="text-sm font-medium text-muted">
            No line items on this bill yet.
          </p>
          <button
            type="button"
            onClick={handleAddItem}
            disabled={disabled}
            className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            Add First Item
          </button>
        </div>
      ) : (
        <>
          {/* ========================================================================= */}
          {/* Desktop Table Layout (>= 768px): Structured Table with Horizontal Scroll */}
          {/* ========================================================================= */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-line bg-background shadow-xs">
            <table className="w-full text-left text-sm text-ink divide-y divide-line border-collapse">
              <thead className="bg-surface text-xs uppercase tracking-wider text-muted font-semibold">
                <tr>
                  <th scope="col" className="px-3 py-3 text-center w-12">
                    #
                  </th>
                  <th scope="col" className="px-3 py-3 min-w-[200px]">
                    Description
                  </th>
                  <th scope="col" className="px-2 py-3 min-w-[110px]">
                    HSN/SAC
                  </th>
                  <th scope="col" className="px-2 py-3 min-w-[90px] text-right">
                    Qty
                  </th>
                  <th scope="col" className="px-2 py-3 min-w-[90px]">
                    Unit
                  </th>
                  <th scope="col" className="px-2 py-3 min-w-[120px] text-right">
                    Unit Price (₹)
                  </th>
                  <th scope="col" className="px-2 py-3 min-w-[130px] text-right">
                    Taxable (₹)
                  </th>
                  <th scope="col" className="px-2 py-3 min-w-[110px] text-center">
                    GST Rate
                  </th>
                  {!effectiveIsInterState ? (
                    <>
                      <th scope="col" className="px-2 py-3 min-w-[100px] text-right">
                        CGST (₹)
                      </th>
                      <th scope="col" className="px-2 py-3 min-w-[100px] text-right">
                        SGST (₹)
                      </th>
                    </>
                  ) : (
                    <th scope="col" className="px-2 py-3 min-w-[110px] text-right">
                      IGST (₹)
                    </th>
                  )}
                  <th scope="col" className="px-2 py-3 min-w-[90px] text-right">
                    Cess (₹)
                  </th>
                  <th scope="col" className="px-3 py-3 min-w-[120px] text-right font-bold">
                    Total (₹)
                  </th>
                  <th scope="col" className="px-2 py-3 w-14 text-center">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item, index) => (
                  <tr
                    key={item.id ?? `row-${item.lineNo || index + 1}`}
                    className="hover:bg-surface/40 transition-colors"
                  >
                    {/* Line # */}
                    <td className="px-3 py-2 text-center text-xs font-mono font-medium text-muted">
                      {item.lineNo || index + 1}
                    </td>

                    {/* Description */}
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          handleUpdateItem(index, 'description', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="Item description"
                        aria-label={`Line ${item.lineNo} description`}
                        className="w-full min-h-[48px] px-3 py-2 text-sm bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* HSN/SAC */}
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={item.hsn ?? ''}
                        onChange={(e) =>
                          handleUpdateItem(index, 'hsn', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="e.g. 8471"
                        aria-label={`Line ${item.lineNo} HSN/SAC`}
                        className="w-full min-h-[48px] px-2.5 py-2 text-sm font-mono bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* Qty */}
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="any"
                        value={item.qty ?? ''}
                        onChange={(e) =>
                          handleUpdateItem(index, 'qty', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="1"
                        aria-label={`Line ${item.lineNo} quantity`}
                        className="w-full min-h-[48px] px-2.5 py-2 text-sm text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* Unit */}
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={item.unit ?? ''}
                        onChange={(e) =>
                          handleUpdateItem(index, 'unit', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="NOS"
                        aria-label={`Line ${item.lineNo} unit`}
                        className="w-full min-h-[48px] px-2.5 py-2 text-sm uppercase bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* Unit Price */}
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        value={item.unitPrice ?? ''}
                        onChange={(e) =>
                          handleUpdateItem(index, 'unitPrice', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="0.00"
                        aria-label={`Line ${item.lineNo} unit price`}
                        className="w-full min-h-[48px] px-2.5 py-2 text-sm text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* Taxable Value */}
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        value={item.taxableValue ?? ''}
                        onChange={(e) =>
                          handleUpdateItem(index, 'taxableValue', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="0.00"
                        aria-label={`Line ${item.lineNo} taxable value`}
                        className="w-full min-h-[48px] px-2.5 py-2 text-sm font-semibold text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* GST Rate Select */}
                    <td className="px-2 py-2">
                      <select
                        value={item.taxRate}
                        onChange={(e) =>
                          handleUpdateItem(index, 'taxRate', e.target.value)
                        }
                        disabled={disabled}
                        aria-label={`Line ${item.lineNo} GST rate`}
                        className="w-full min-h-[48px] px-2 py-2 text-sm text-center bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      >
                        {/* Include current rate if unusual */}
                        {!PLAUSIBLE_GST_RATES.includes(item.taxRate as (typeof PLAUSIBLE_GST_RATES)[number]) && (
                          <option value={item.taxRate}>{item.taxRate}% (custom)</option>
                        )}
                        {PLAUSIBLE_GST_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}%
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* CGST + SGST (Intra-state) */}
                    {!effectiveIsInterState ? (
                      <>
                        <td className="px-2 py-2 text-right text-xs font-mono text-muted select-none">
                          {formatINR(item.cgst)}
                        </td>
                        <td className="px-2 py-2 text-right text-xs font-mono text-muted select-none">
                          {formatINR(item.sgst)}
                        </td>
                      </>
                    ) : (
                      /* IGST (Inter-state) */
                      <td className="px-2 py-2 text-right text-xs font-mono text-muted select-none">
                        {formatINR(item.igst)}
                      </td>
                    )}

                    {/* Cess */}
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        value={item.cess || ''}
                        onChange={(e) =>
                          handleUpdateItem(index, 'cess', e.target.value)
                        }
                        disabled={disabled}
                        placeholder="0"
                        aria-label={`Line ${item.lineNo} cess`}
                        className="w-full min-h-[48px] px-2 py-2 text-xs text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                      />
                    </td>

                    {/* Line Total */}
                    <td className="px-3 py-2 text-right text-sm font-bold text-ink whitespace-nowrap">
                      {formatINR(item.total)}
                    </td>

                    {/* Remove Action Button */}
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(index)}
                        disabled={disabled}
                        aria-label={`Remove line ${item.lineNo}: ${item.description || 'item'}`}
                        className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] rounded-lg border border-line bg-surface hover:bg-background text-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                      >
                        <span className="text-base font-bold select-none leading-none" aria-hidden="true">
                          ×
                        </span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ========================================================================= */}
          {/* Mobile Stacked Card View (< 768px): Touch-Friendly Accessible Cards       */}
          {/* ========================================================================= */}
          <div className="md:hidden space-y-4">
            {items.map((item, index) => (
              <div
                key={item.id ?? `mobile-card-${item.lineNo || index + 1}`}
                className="rounded-xl border border-line bg-surface p-4 space-y-3"
              >
                {/* Card Header: Line # + Remove Button */}
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <span className="text-sm font-bold text-ink">
                    Line #{item.lineNo || index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(index)}
                    disabled={disabled}
                    aria-label={`Remove line ${item.lineNo}`}
                    className="inline-flex items-center justify-center min-h-[48px] px-3 rounded-lg border border-line bg-background text-xs font-semibold text-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                  >
                    Remove Item
                  </button>
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label
                    htmlFor={`mob-desc-${index}`}
                    className="text-xs font-semibold text-muted"
                  >
                    Description
                  </label>
                  <input
                    id={`mob-desc-${index}`}
                    type="text"
                    value={item.description}
                    onChange={(e) =>
                      handleUpdateItem(index, 'description', e.target.value)
                    }
                    disabled={disabled}
                    placeholder="Item description"
                    className="w-full min-h-[48px] px-3.5 py-3 text-base bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                  />
                </div>

                {/* HSN & Rate */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-hsn-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      HSN / SAC
                    </label>
                    <input
                      id={`mob-hsn-${index}`}
                      type="text"
                      value={item.hsn ?? ''}
                      onChange={(e) =>
                        handleUpdateItem(index, 'hsn', e.target.value)
                      }
                      disabled={disabled}
                      placeholder="e.g. 8471"
                      className="w-full min-h-[48px] px-3 py-3 text-sm font-mono bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-rate-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      GST Rate
                    </label>
                    <select
                      id={`mob-rate-${index}`}
                      value={item.taxRate}
                      onChange={(e) =>
                        handleUpdateItem(index, 'taxRate', e.target.value)
                      }
                      disabled={disabled}
                      className="w-full min-h-[48px] px-3 py-3 text-sm bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    >
                      {!PLAUSIBLE_GST_RATES.includes(item.taxRate as (typeof PLAUSIBLE_GST_RATES)[number]) && (
                        <option value={item.taxRate}>{item.taxRate}% (custom)</option>
                      )}
                      {PLAUSIBLE_GST_RATES.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}%
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Qty, Unit, Unit Price */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-qty-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      Qty
                    </label>
                    <input
                      id={`mob-qty-${index}`}
                      type="number"
                      step="any"
                      value={item.qty ?? ''}
                      onChange={(e) =>
                        handleUpdateItem(index, 'qty', e.target.value)
                      }
                      disabled={disabled}
                      placeholder="1"
                      className="w-full min-h-[48px] px-2.5 py-3 text-sm text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-unit-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      Unit
                    </label>
                    <input
                      id={`mob-unit-${index}`}
                      type="text"
                      value={item.unit ?? ''}
                      onChange={(e) =>
                        handleUpdateItem(index, 'unit', e.target.value)
                      }
                      disabled={disabled}
                      placeholder="NOS"
                      className="w-full min-h-[48px] px-2.5 py-3 text-sm uppercase bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-price-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      Price (₹)
                    </label>
                    <input
                      id={`mob-price-${index}`}
                      type="number"
                      step="0.01"
                      value={item.unitPrice ?? ''}
                      onChange={(e) =>
                        handleUpdateItem(index, 'unitPrice', e.target.value)
                      }
                      disabled={disabled}
                      placeholder="0.00"
                      className="w-full min-h-[48px] px-2.5 py-3 text-sm text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    />
                  </div>
                </div>

                {/* Taxable & Cess */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-taxable-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      Taxable Value (₹)
                    </label>
                    <input
                      id={`mob-taxable-${index}`}
                      type="number"
                      step="0.01"
                      value={item.taxableValue ?? ''}
                      onChange={(e) =>
                        handleUpdateItem(index, 'taxableValue', e.target.value)
                      }
                      disabled={disabled}
                      className="w-full min-h-[48px] px-3 py-3 text-sm font-semibold text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`mob-cess-${index}`}
                      className="text-xs font-semibold text-muted"
                    >
                      Cess (₹)
                    </label>
                    <input
                      id={`mob-cess-${index}`}
                      type="number"
                      step="0.01"
                      value={item.cess || ''}
                      onChange={(e) =>
                        handleUpdateItem(index, 'cess', e.target.value)
                      }
                      disabled={disabled}
                      placeholder="0.00"
                      className="w-full min-h-[48px] px-3 py-3 text-sm text-right bg-background border border-line rounded-lg text-ink focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-50"
                    />
                  </div>
                </div>

                {/* Tax Calculation & Line Total Breakdown */}
                <div className="pt-2 border-t border-line text-xs space-y-1">
                  {!effectiveIsInterState ? (
                    <div className="flex justify-between text-muted">
                      <span>CGST: {formatINR(item.cgst)}</span>
                      <span>SGST: {formatINR(item.sgst)}</span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-muted">
                      <span>IGST ({item.taxRate}%):</span>
                      <span>{formatINR(item.igst)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm text-ink pt-1 border-t border-line">
                    <span>Line Total:</span>
                    <span>{formatINR(item.total)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* ========================================================================= */}
          {/* Summary & Totals Bar                                                      */}
          {/* ========================================================================= */}
          <div className="rounded-xl border border-line bg-surface p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-muted block">Taxable Subtotal</span>
                <span className="font-semibold text-sm text-ink font-mono">
                  {formatINR(summary.totalTaxable)}
                </span>
              </div>

              {!effectiveIsInterState ? (
                <>
                  <div>
                    <span className="text-muted block">Total CGST</span>
                    <span className="font-semibold text-sm text-ink font-mono">
                      {formatINR(summary.totalCgst)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted block">Total SGST</span>
                    <span className="font-semibold text-sm text-ink font-mono">
                      {formatINR(summary.totalSgst)}
                    </span>
                  </div>
                </>
              ) : (
                <div>
                  <span className="text-muted block">Total IGST</span>
                  <span className="font-semibold text-sm text-ink font-mono">
                    {formatINR(summary.totalIgst)}
                  </span>
                </div>
              )}

              {summary.totalCess > 0 && (
                <div>
                  <span className="text-muted block">Total Cess</span>
                  <span className="font-semibold text-sm text-ink font-mono">
                    {formatINR(summary.totalCess)}
                  </span>
                </div>
              )}

              <div className="pl-2 border-l border-line">
                <span className="text-muted block">Lines Total</span>
                <span className="font-bold text-base text-ink font-mono">
                  {formatINR(summary.grandTotal)}
                </span>
              </div>
            </div>

            {/* Bottom Add Item Button */}
            <button
              type="button"
              onClick={handleAddItem}
              disabled={disabled}
              className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg border border-line bg-background hover:bg-surface text-sm font-semibold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              <span className="text-lg font-bold mr-1.5 leading-none" aria-hidden="true">
                +
              </span>
              <span>Add Another Item</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default LineItemsEditor;
