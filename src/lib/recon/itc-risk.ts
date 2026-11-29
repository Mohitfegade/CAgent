/**
 * Input Tax Credit (ITC) at Risk Calculation & Integer Paise Money Helpers
 *
 * Statutory Rule:
 * ITC AT RISK = Tax on approved invoices missing in 2B
 *             + Tax difference on mismatches where 2B < books.
 *
 * Every rupee of risk is strictly linked to underlying invoice IDs.
 * Arithmetic is executed in integer paise to eliminate floating-point rounding errors.
 */

import type { MatchResult } from './matcher';

export interface SupplierRiskSummary {
  supplier_gstin: string;
  supplier_name: string;
  total_itc_at_risk: number;
  total_invoices_at_risk: number;
  invoice_ids: string[];
}

export interface ClientRiskReport {
  total_itc_at_risk: number;
  missing_in_2b_risk: number;
  mismatch_risk: number;
  total_invoices_at_risk: number;
  invoice_ids: string[];
  by_supplier: Record<string, SupplierRiskSummary>;
}

// ---------------------------------------------------------------------------
// Integer Paise Money Helpers
// ---------------------------------------------------------------------------

/**
 * Converts a rupee float value into integer paise.
 */
export function toPaise(rupees: number): number {
  return Math.round((rupees || 0) * 100);
}

/**
 * Converts integer paise back into a two-decimal rupee float.
 */
export function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/**
 * Formats a rupee amount in Indian currency notation (e.g., '₹1,25,000.00').
 */
export function formatRupees(rupees: number): string {
  const rounded = Math.round((rupees || 0) * 100) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

/**
 * Computes signed tax impact in integer paise for a books invoice or GSTR-2B record.
 *
 * Credit-note sign handling:
 * - Credit notes (`is_credit_note === true`) reduce eligible ITC regardless of whether
 *   the underlying source stored positive magnitudes (portal format) or negative values.
 *   We therefore normalize credit-note tax to a negative paise value (`-Math.abs(...)`),
 *   matching `calculateDiffs` in `matcher.ts`.
 * - Regular invoices retain their signed paise sum so any pre-signed negative adjustment
 *   is also preserved without `Math.abs` sign-inversion bugs.
 */
export function getSignedTaxPaise(doc: {
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  is_credit_note?: boolean;
}): number {
  if (doc.is_credit_note) {
    return -(
      Math.abs(toPaise(doc.cgst)) +
      Math.abs(toPaise(doc.sgst)) +
      Math.abs(toPaise(doc.igst)) +
      Math.abs(toPaise(doc.cess))
    );
  }
  return toPaise(doc.cgst) + toPaise(doc.sgst) + toPaise(doc.igst) + toPaise(doc.cess);
}

/**
 * Calculates ITC at risk for a single reconciliation result.
 *
 * Credit-note rules:
 * - Matched / period-shifted / fuzzy-matched items (including matched credit notes) carry 0 risk.
 * - `missing_in_2b` credit notes have negative signed tax impact (ITC reduction already booked),
 *   so they clamp to 0 risk and NEVER artificially inflate positive ITC at risk.
 * - `mismatch` items compare signed books tax vs. signed GSTR-2B tax (`booksTaxPaise - recTaxPaise`):
 *   only when GSTR-2B net tax is strictly less than books net tax (e.g., regular invoice where
 *   2B < books, or credit note where 2B reduces ITC more than books) is the positive excess
 *   booked as ITC at risk.
 *
 * Returns { riskPaise, riskRupees, invoiceId }
 */
export function calculateItemItcAtRisk(result: MatchResult): {
  riskPaise: number;
  riskRupees: number;
  invoiceId: string | null;
} {
  // 1. Missing in 2B: Full tax on approved purchase invoice is at risk (credit notes -> 0)
  if (result.status === 'missing_in_2b' && result.invoice) {
    const inv = result.invoice;
    const taxPaise = getSignedTaxPaise(inv);
    const finalPaise = Math.max(0, taxPaise);
    if (finalPaise > 0) {
      return {
        riskPaise: finalPaise,
        riskRupees: toRupees(finalPaise),
        invoiceId: inv.id,
      };
    }
    return { riskPaise: 0, riskRupees: 0, invoiceId: null };
  }

  // 2. Mismatch: If signed 2B tax is less than signed books tax, the difference is at risk
  if (result.status === 'mismatch' && result.invoice) {
    const inv = result.invoice;
    let mismatchPaise = 0;

    if (result.record) {
      const rec = result.record;
      const booksTaxPaise = getSignedTaxPaise(inv);
      const recTaxPaise = getSignedTaxPaise(rec);

      if (recTaxPaise < booksTaxPaise) {
        mismatchPaise = Math.max(0, booksTaxPaise - recTaxPaise);
      }
    } else if (result.diff_tax > 0) {
      mismatchPaise = toPaise(result.diff_tax);
    }

    if (mismatchPaise > 0) {
      return {
        riskPaise: mismatchPaise,
        riskRupees: toRupees(mismatchPaise),
        invoiceId: inv.id,
      };
    }
  }

  return { riskPaise: 0, riskRupees: 0, invoiceId: null };
}

/**
 * Calculates complete ITC at risk report across all reconciliation matches.
 */
export function calculateItcAtRiskReport(results: MatchResult[]): ClientRiskReport {
  let totalRiskPaise = 0;
  let missingIn2bRiskPaise = 0;
  let mismatchRiskPaise = 0;
  const allInvoiceIds = new Set<string>();
  const supplierMap = new Map<string, SupplierRiskSummary>();

  for (const item of results) {
    const { riskPaise, invoiceId } = calculateItemItcAtRisk(item);
    if (riskPaise > 0 && invoiceId) {
      totalRiskPaise += riskPaise;
      allInvoiceIds.add(invoiceId);

      if (item.status === 'missing_in_2b') {
        missingIn2bRiskPaise += riskPaise;
      } else if (item.status === 'mismatch') {
        mismatchRiskPaise += riskPaise;
      }

      const supplierGstin = item.invoice?.supplier_gstin || 'UNKNOWN';
      const supplierName =
        item.invoice?.supplier_name || item.record?.supplier_name || supplierGstin;

      let supplierSummary = supplierMap.get(supplierGstin);
      if (!supplierSummary) {
        supplierSummary = {
          supplier_gstin: supplierGstin,
          supplier_name: supplierName,
          total_itc_at_risk: 0,
          total_invoices_at_risk: 0,
          invoice_ids: [],
        };
        supplierMap.set(supplierGstin, supplierSummary);
      }

      supplierSummary.total_itc_at_risk = toRupees(
        toPaise(supplierSummary.total_itc_at_risk) + riskPaise
      );
      supplierSummary.total_invoices_at_risk += 1;
      supplierSummary.invoice_ids.push(invoiceId);
    }
  }

  const bySupplier: Record<string, SupplierRiskSummary> = {};
  for (const [gstin, summary] of supplierMap.entries()) {
    bySupplier[gstin] = summary;
  }

  return {
    total_itc_at_risk: toRupees(Math.max(0, totalRiskPaise)),
    missing_in_2b_risk: toRupees(Math.max(0, missingIn2bRiskPaise)),
    mismatch_risk: toRupees(Math.max(0, mismatchRiskPaise)),
    total_invoices_at_risk: allInvoiceIds.size,
    invoice_ids: Array.from(allInvoiceIds),
    by_supplier: bySupplier,
  };
}
