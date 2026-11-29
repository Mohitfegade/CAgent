/**
 * Deterministic Inward Invoice & GSTR-2B Multi-Pass Matcher
 *
 * Implements strict, deterministic multi-pass reconciliation:
 * - Pass 1 (P1): Exact match (Supplier GSTIN + Normalized Invoice No + Financial Year)
 * - Pass 2 (P2): Value tolerance match (Normalized No + differences within statutory tolerance)
 * - Pass 3 (P3): Period shift (Same supplier & invoice number reported in adjacent period)
 * - Pass 4 (P4): Fuzzy match (Same supplier, amount within tolerance, date within 7 days, edit distance <= 2)
 *
 * Unmatched approved invoices -> missing_in_2b
 * Unmatched GSTR-2B records   -> missing_in_books
 */

import { normalizeInvoiceNo, normalizeGstin } from '@/lib/gstr2b/normalize';
import type { ReconStatus } from '@/lib/domain/reconciliation';

export interface BooksInvoice {
  id: string;
  invoice_no: string;
  invoice_no_norm?: string;
  supplier_id: string | null;
  supplier_gstin: string;
  supplier_name?: string | null;
  invoice_date: string; // YYYY-MM-DD
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
  is_credit_note?: boolean;
}

export interface Gstr2bInwardRecord {
  id: string;
  doc_no: string;
  doc_no_norm?: string;
  supplier_gstin: string;
  supplier_name?: string | null;
  doc_date: string; // YYYY-MM-DD
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total?: number;
  is_credit_note: boolean;
  section: string;
  return_period_fp: string;
}

export interface DiffBreakdown {
  taxable_diff: number;
  cgst_diff: number;
  sgst_diff: number;
  igst_diff: number;
  cess_diff: number;
  total_tax_diff: number;
  total_diff: number;
}

export interface MatchResult {
  invoice_id: string | null;
  gstr2b_record_id: string | null;
  status: ReconStatus;
  match_pass: 1 | 2 | 3 | 4 | null;
  diff_taxable: number;
  diff_tax: number;
  diffs: DiffBreakdown;
  invoice?: BooksInvoice;
  record?: Gstr2bInwardRecord;
}

export interface MatchOptions {
  taxableTolerance?: number;
  taxTolerance?: number;
}

const DEFAULT_TAXABLE_TOLERANCE = 1.0;
const DEFAULT_TAX_TOLERANCE = 1.0;

/**
 * Derives Indian Financial Year string (e.g., '2026-2027') from a YYYY-MM-DD date.
 */
export function getFinancialYear(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length < 3) return '';
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(month)) return '';
  return month >= 4 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

/**
 * Computes Levenshtein distance between two strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
  }
  return dp[m][n];
}

/**
 * Checks if two dates are within N days of each other.
 */
export function isWithinDays(dateStrA: string, dateStrB: string, days: number): boolean {
  const tA = new Date(dateStrA).getTime();
  const tB = new Date(dateStrB).getTime();
  if (isNaN(tA) || isNaN(tB)) return false;
  const diffDays = Math.abs(tA - tB) / (1000 * 60 * 60 * 24);
  return diffDays <= days;
}

/**
 * Checks if two MMYYYY periods or dates represent adjacent months.
 */
export function isAdjacentPeriod(dateStrOrFpA: string, dateStrOrFpB: string): boolean {
  const parseFp = (s: string): { year: number; month: number } | null => {
    if (/^\d{6}$/.test(s)) {
      const mm = parseInt(s.slice(0, 2), 10);
      const yyyy = parseInt(s.slice(2), 10);
      return { year: yyyy, month: mm };
    }
    if (/^\d{4}-\d{2}/.test(s)) {
      const parts = s.split('-');
      return { year: parseInt(parts[0], 10), month: parseInt(parts[1], 10) };
    }
    return null;
  };

  const a = parseFp(dateStrOrFpA);
  const b = parseFp(dateStrOrFpB);
  if (!a || !b) return false;

  const monthIdxA = a.year * 12 + a.month;
  const monthIdxB = b.year * 12 + b.month;
  return Math.abs(monthIdxA - monthIdxB) === 1;
}

/**
 * Computes difference breakdown between books invoice and 2B record.
 */
export function calculateDiffs(invoice: BooksInvoice, record: Gstr2bInwardRecord): DiffBreakdown {
  const signMultiplier = record.is_credit_note ? -1 : 1;
  const recordTaxable = Math.abs(record.taxable_value) * signMultiplier;
  const recordCgst = Math.abs(record.cgst) * signMultiplier;
  const recordSgst = Math.abs(record.sgst) * signMultiplier;
  const recordIgst = Math.abs(record.igst) * signMultiplier;
  const recordCess = Math.abs(record.cess) * signMultiplier;
  const recordTaxTotal = recordCgst + recordSgst + recordIgst + recordCess;
  const recordTotal = recordTaxable + recordTaxTotal;

  const booksSign = invoice.is_credit_note ? -1 : 1;
  const booksTaxable = Math.abs(invoice.taxable_value) * booksSign;
  const booksCgst = Math.abs(invoice.cgst) * booksSign;
  const booksSgst = Math.abs(invoice.sgst) * booksSign;
  const booksIgst = Math.abs(invoice.igst) * booksSign;
  const booksCess = Math.abs(invoice.cess) * booksSign;
  const booksTaxTotal = booksCgst + booksSgst + booksIgst + booksCess;
  const booksTotal = booksTaxable + booksTaxTotal;

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    taxable_diff: round2(booksTaxable - recordTaxable),
    cgst_diff: round2(booksCgst - recordCgst),
    sgst_diff: round2(booksSgst - recordSgst),
    igst_diff: round2(booksIgst - recordIgst),
    cess_diff: round2(booksCess - recordCess),
    total_tax_diff: round2(booksTaxTotal - recordTaxTotal),
    total_diff: round2(booksTotal - recordTotal),
  };
}

/**
 * Executes 4-pass deterministic invoice reconciliation.
 */
export function matchInvoices(
  booksInvoices: BooksInvoice[],
  gstr2bRecords: Gstr2bInwardRecord[],
  options?: MatchOptions
): MatchResult[] {
  const taxableTol = options?.taxableTolerance ?? DEFAULT_TAXABLE_TOLERANCE;
  const taxTol = options?.taxTolerance ?? DEFAULT_TAX_TOLERANCE;

  // Prepare normalized structures (always canonicalize via normalizeInvoiceNo/normalizeGstin)
  const invoices = booksInvoices.map((inv) => ({
    ...inv,
    invoice_no_norm: normalizeInvoiceNo(inv.invoice_no || inv.invoice_no_norm || ''),
    supplier_gstin_norm: normalizeGstin(inv.supplier_gstin),
    fy: getFinancialYear(inv.invoice_date),
  }));

  const records = gstr2bRecords.map((rec) => ({
    ...rec,
    doc_no_norm: normalizeInvoiceNo(rec.doc_no || rec.doc_no_norm || ''),
    supplier_gstin_norm: normalizeGstin(rec.supplier_gstin),
    fy: getFinancialYear(rec.doc_date),
  }));

  const matchedInvoiceIds = new Set<string>();
  const matchedRecordIds = new Set<string>();
  const results: MatchResult[] = [];

  // ---------------------------------------------------------------------------
  // Pass 1: Exact Match (Supplier GSTIN + Normalized No + FY)
  // ---------------------------------------------------------------------------
  for (const inv of invoices) {
    if (matchedInvoiceIds.has(inv.id)) continue;

    for (const rec of records) {
      if (matchedRecordIds.has(rec.id)) continue;

      if (
        inv.supplier_gstin_norm === rec.supplier_gstin_norm &&
        inv.invoice_no_norm === rec.doc_no_norm &&
        inv.fy === rec.fy &&
        !isAdjacentPeriod(inv.invoice_date, rec.return_period_fp)
      ) {
        const diffs = calculateDiffs(inv, rec);
        const isExact =
          Math.abs(diffs.taxable_diff) < 0.01 &&
          Math.abs(diffs.total_tax_diff) < 0.01;

        if (isExact) {
          results.push({
            invoice_id: inv.id,
            gstr2b_record_id: rec.id,
            status: 'matched',
            match_pass: 1,
            diff_taxable: diffs.taxable_diff,
            diff_tax: diffs.total_tax_diff,
            diffs,
            invoice: inv,
            record: rec,
          });

          matchedInvoiceIds.add(inv.id);
          matchedRecordIds.add(rec.id);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pass 2: Value Tolerance Match (Normalized Number + Amount tolerance)
  // ---------------------------------------------------------------------------
  for (const inv of invoices) {
    if (matchedInvoiceIds.has(inv.id)) continue;

    for (const rec of records) {
      if (matchedRecordIds.has(rec.id)) continue;

      if (
        inv.supplier_gstin_norm === rec.supplier_gstin_norm &&
        inv.invoice_no_norm === rec.doc_no_norm &&
        inv.fy === rec.fy &&
        !isAdjacentPeriod(inv.invoice_date, rec.return_period_fp)
      ) {
        const diffs = calculateDiffs(inv, rec);
        const withinTol =
          Math.abs(diffs.taxable_diff) <= taxableTol &&
          Math.abs(diffs.total_tax_diff) <= taxTol;

        results.push({
          invoice_id: inv.id,
          gstr2b_record_id: rec.id,
          status: withinTol ? 'matched' : 'mismatch',
          match_pass: 2,
          diff_taxable: diffs.taxable_diff,
          diff_tax: diffs.total_tax_diff,
          diffs,
          invoice: inv,
          record: rec,
        });

        matchedInvoiceIds.add(inv.id);
        matchedRecordIds.add(rec.id);
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pass 3: Period Shift (Same supplier + Normalized No + Tolerance in adjacent period)
  // ---------------------------------------------------------------------------
  for (const inv of invoices) {
    if (matchedInvoiceIds.has(inv.id)) continue;

    for (const rec of records) {
      if (matchedRecordIds.has(rec.id)) continue;

      if (
        inv.supplier_gstin_norm === rec.supplier_gstin_norm &&
        inv.invoice_no_norm === rec.doc_no_norm &&
        inv.fy === rec.fy &&
        isAdjacentPeriod(inv.invoice_date, rec.return_period_fp)
      ) {
        const diffs = calculateDiffs(inv, rec);
        const withinTol =
          Math.abs(diffs.taxable_diff) <= taxableTol &&
          Math.abs(diffs.total_tax_diff) <= taxTol;

        if (!withinTol) continue;

        results.push({
          invoice_id: inv.id,
          gstr2b_record_id: rec.id,
          status: 'period_shift',
          match_pass: 3,
          diff_taxable: diffs.taxable_diff,
          diff_tax: diffs.total_tax_diff,
          diffs,
          invoice: inv,
          record: rec,
        });

        matchedInvoiceIds.add(inv.id);
        matchedRecordIds.add(rec.id);
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pass 4: Fuzzy Match (Same supplier, amount within tolerance, date +-7d, edit dist <= 2)
  // ---------------------------------------------------------------------------
  for (const inv of invoices) {
    if (matchedInvoiceIds.has(inv.id)) continue;

    for (const rec of records) {
      if (matchedRecordIds.has(rec.id)) continue;

      if (inv.supplier_gstin_norm === rec.supplier_gstin_norm) {
        const diffs = calculateDiffs(inv, rec);
        const amountMatches =
          Math.abs(diffs.taxable_diff) <= taxableTol &&
          Math.abs(diffs.total_tax_diff) <= taxTol;

        const dateClose = isWithinDays(inv.invoice_date, rec.doc_date, 7);

        // Check edit distance on normalized or raw numbers
        const distNorm = levenshteinDistance(inv.invoice_no_norm, rec.doc_no_norm);
        const distRaw = levenshteinDistance(inv.invoice_no.toUpperCase(), rec.doc_no.toUpperCase());
        const minDistance = Math.min(distNorm, distRaw);

        if (amountMatches && dateClose && minDistance <= 2) {
          results.push({
            invoice_id: inv.id,
            gstr2b_record_id: rec.id,
            status: 'fuzzy_match',
            match_pass: 4,
            diff_taxable: diffs.taxable_diff,
            diff_tax: diffs.total_tax_diff,
            diffs,
            invoice: inv,
            record: rec,
          });

          matchedInvoiceIds.add(inv.id);
          matchedRecordIds.add(rec.id);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Missing in 2B: Approved purchase invoices with no match in GSTR-2B
  // ---------------------------------------------------------------------------
  for (const inv of invoices) {
    if (!matchedInvoiceIds.has(inv.id)) {
      const booksTaxable = inv.is_credit_note ? -Math.abs(inv.taxable_value) : inv.taxable_value;
      const booksCgst = inv.is_credit_note ? -Math.abs(inv.cgst) : inv.cgst;
      const booksSgst = inv.is_credit_note ? -Math.abs(inv.sgst) : inv.sgst;
      const booksIgst = inv.is_credit_note ? -Math.abs(inv.igst) : inv.igst;
      const booksCess = inv.is_credit_note ? -Math.abs(inv.cess) : inv.cess;
      const booksTax = booksCgst + booksSgst + booksIgst + booksCess;
      const booksTotal = inv.is_credit_note ? -Math.abs(inv.total) : inv.total;

      results.push({
        invoice_id: inv.id,
        gstr2b_record_id: null,
        status: 'missing_in_2b',
        match_pass: null,
        diff_taxable: booksTaxable,
        diff_tax: booksTax,
        diffs: {
          taxable_diff: booksTaxable,
          cgst_diff: booksCgst,
          sgst_diff: booksSgst,
          igst_diff: booksIgst,
          cess_diff: booksCess,
          total_tax_diff: booksTax,
          total_diff: booksTotal,
        },
        invoice: inv,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Missing in Books: GSTR-2B records with no match in purchase books
  // ---------------------------------------------------------------------------
  for (const rec of records) {
    if (!matchedRecordIds.has(rec.id)) {
      const recTaxable = rec.is_credit_note ? -Math.abs(rec.taxable_value) : rec.taxable_value;
      const recCgst = rec.is_credit_note ? -Math.abs(rec.cgst) : rec.cgst;
      const recSgst = rec.is_credit_note ? -Math.abs(rec.sgst) : rec.sgst;
      const recIgst = rec.is_credit_note ? -Math.abs(rec.igst) : rec.igst;
      const recCess = rec.is_credit_note ? -Math.abs(rec.cess) : rec.cess;
      const recTax = recCgst + recSgst + recIgst + recCess;
      const rawTotal = rec.total ?? (rec.taxable_value + rec.cgst + rec.sgst + rec.igst + rec.cess);
      const recTotal = rec.is_credit_note ? -Math.abs(rawTotal) : rawTotal;

      results.push({
        invoice_id: null,
        gstr2b_record_id: rec.id,
        status: 'missing_in_books',
        match_pass: null,
        diff_taxable: -recTaxable,
        diff_tax: -recTax,
        diffs: {
          taxable_diff: -recTaxable,
          cgst_diff: -recCgst,
          sgst_diff: -recSgst,
          igst_diff: -recIgst,
          cess_diff: -recCess,
          total_tax_diff: -recTax,
          total_diff: -recTotal,
        },
        record: rec,
      });
    }
  }

  return results;
}
