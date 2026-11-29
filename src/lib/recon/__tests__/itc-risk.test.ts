import { describe, it, expect } from 'vitest';
import {
  calculateItemItcAtRisk,
  calculateItcAtRiskReport,
  getSignedTaxPaise,
} from '../itc-risk';
import { calculateDiffs, matchInvoices, type BooksInvoice, type Gstr2bInwardRecord, type MatchResult } from '../matcher';

function makeInvoice(overrides: Partial<BooksInvoice> = {}): BooksInvoice {
  return {
    id: 'inv-1',
    invoice_no: 'INV-001',
    supplier_id: 'sup-1',
    supplier_gstin: '27AAPFU0939F1ZV',
    supplier_name: 'Mock Paper Mills',
    invoice_date: '2026-04-10',
    taxable_value: 10000,
    cgst: 900,
    sgst: 900,
    igst: 0,
    cess: 0,
    total: 11800,
    ...overrides,
  };
}

function makeRecord(overrides: Partial<Gstr2bInwardRecord> = {}): Gstr2bInwardRecord {
  return {
    id: 'rec-1',
    doc_no: 'INV-001',
    supplier_gstin: '27AAPFU0939F1ZV',
    supplier_name: 'Mock Paper Mills',
    doc_date: '2026-04-10',
    taxable_value: 10000,
    cgst: 900,
    sgst: 900,
    igst: 0,
    cess: 0,
    total: 11800,
    is_credit_note: false,
    section: 'b2b',
    return_period_fp: '042026',
    ...overrides,
  };
}

describe('ITC at Risk - Credit Note Sign Handling', () => {
  it('normalizes credit note signed tax paise negatively regardless of positive/negative input storage', () => {
    expect(
      getSignedTaxPaise({ cgst: 90, sgst: 90, igst: 0, cess: 0, is_credit_note: true })
    ).toBe(-18000);
    expect(
      getSignedTaxPaise({ cgst: -90, sgst: -90, igst: 0, cess: 0, is_credit_note: true })
    ).toBe(-18000);
    expect(
      getSignedTaxPaise({ cgst: 90, sgst: 90, igst: 0, cess: 0, is_credit_note: false })
    ).toBe(18000);
  });

  it('computes 0 risk for matched credit notes', () => {
    const inv = makeInvoice({
      id: 'cn-1',
      invoice_no: 'CN-001',
      taxable_value: -1000,
      cgst: -90,
      sgst: -90,
      total: -1180,
      is_credit_note: true,
    });
    const rec = makeRecord({
      id: 'rec-cn-1',
      doc_no: 'CN-001',
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      total: 1180,
      is_credit_note: true,
      section: 'cdnr',
    });

    const matches = matchInvoices([inv], [rec]);
    expect(matches).toHaveLength(1);
    expect(matches[0].status).toBe('matched');

    const risk = calculateItemItcAtRisk(matches[0]);
    expect(risk.riskPaise).toBe(0);
    expect(risk.riskRupees).toBe(0);
  });

  it('does NOT inflate ITC at risk for unmatched credit notes (missing_in_2b) whether stored positive or negative', () => {
    const cnNegative = makeInvoice({
      id: 'cn-neg',
      invoice_no: 'CN-NEG',
      taxable_value: -1000,
      cgst: -90,
      sgst: -90,
      total: -1180,
      is_credit_note: true,
    });
    const cnPositive = makeInvoice({
      id: 'cn-pos',
      invoice_no: 'CN-POS',
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      total: 1180,
      is_credit_note: true,
    });
    const regularInv = makeInvoice({
      id: 'inv-reg',
      invoice_no: 'INV-REG',
      taxable_value: 10000,
      cgst: 900,
      sgst: 900,
      total: 11800,
      is_credit_note: false,
    });

    const matches = matchInvoices([cnNegative, cnPositive, regularInv], []);
    for (const m of matches) {
      if (m.invoice_id === 'cn-neg' || m.invoice_id === 'cn-pos') {
        expect(calculateItemItcAtRisk(m).riskRupees).toBe(0);
      }
    }

    const report = calculateItcAtRiskReport(matches);
    expect(report.total_itc_at_risk).toBe(1800);
    expect(report.missing_in_2b_risk).toBe(1800);
    expect(report.total_invoices_at_risk).toBe(1);
    expect(report.invoice_ids).toEqual(['inv-reg']);

    // Credit-note-only report must never go negative
    const cnOnlyReport = calculateItcAtRiskReport(
      matches.filter((m) => m.invoice_id !== 'inv-reg')
    );
    expect(cnOnlyReport.total_itc_at_risk).toBe(0);
    expect(cnOnlyReport.total_invoices_at_risk).toBe(0);
  });

  it('handles credit note mismatches accurately without Math.abs sign inversion bugs', () => {
    // Case A: Books reduced ITC by 100 (-100), 2B reduced ITC by 200 (-200, portal-positive storage)
    // Books net ITC (-100) > 2B net ITC (-200) => Rs 100 at risk
    const invA = makeInvoice({
      id: 'cn-a',
      invoice_no: 'CN-A',
      taxable_value: -555.56,
      cgst: -50,
      sgst: -50,
      total: -655.56,
      is_credit_note: true,
    });
    const recA = makeRecord({
      id: 'rec-cn-a',
      doc_no: 'CN-A',
      taxable_value: 1111.11,
      cgst: 100,
      sgst: 100,
      total: 1311.11,
      is_credit_note: true,
      section: 'cdnr',
    });
    const diffsA = calculateDiffs(invA, recA);
    const matchA: MatchResult = {
      invoice_id: invA.id,
      gstr2b_record_id: recA.id,
      status: 'mismatch',
      match_pass: 2,
      diff_taxable: diffsA.taxable_diff,
      diff_tax: diffsA.total_tax_diff,
      diffs: diffsA,
      invoice: invA,
      record: recA,
    };
    expect(calculateItemItcAtRisk(matchA).riskRupees).toBe(100);

    // Case B: Books reduced ITC by 200 (stored positive with is_credit_note: true), 2B reduced ITC by 100 (stored negative)
    // Books net ITC (-200) < 2B net ITC (-100) => 0 risk (must NOT inflate to 300!)
    const invB = makeInvoice({
      id: 'cn-b',
      invoice_no: 'CN-B',
      taxable_value: 1111.11,
      cgst: 100,
      sgst: 100,
      total: 1311.11,
      is_credit_note: true,
    });
    const recB = makeRecord({
      id: 'rec-cn-b',
      doc_no: 'CN-B',
      taxable_value: -555.56,
      cgst: -50,
      sgst: -50,
      total: -655.56,
      is_credit_note: true,
      section: 'cdnr',
    });
    const diffsB = calculateDiffs(invB, recB);
    const matchB: MatchResult = {
      invoice_id: invB.id,
      gstr2b_record_id: recB.id,
      status: 'mismatch',
      match_pass: 2,
      diff_taxable: diffsB.taxable_diff,
      diff_tax: diffsB.total_tax_diff,
      diffs: diffsB,
      invoice: invB,
      record: recB,
    };
    expect(calculateItemItcAtRisk(matchB).riskRupees).toBe(0);

    const report = calculateItcAtRiskReport([matchA, matchB]);
    expect(report.total_itc_at_risk).toBe(100);
    expect(report.mismatch_risk).toBe(100);
    expect(report.invoice_ids).toEqual(['cn-a']);
  });
});
