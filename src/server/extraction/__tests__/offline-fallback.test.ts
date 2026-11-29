import { describe, it, expect } from 'vitest';
import {
  extractWithOfflineFallback,
  DEFAULT_OFFLINE_CONFIDENCE,
} from '../offline-fallback';

describe('Offline Extraction Fallback (Regex-only on text layer)', () => {
  const sampleOcrText = `
TAX INVOICE
Supreme Industrial Fasteners Pvt Ltd
Plot 105, Phase 2, GIDC Vatva, Ahmedabad, Gujarat 382445
GSTIN: 24AAACS1122C1Z4
State: Gujarat (Code: 24)

Billed To:
Apex Industrial Supplies
Gala 4, Industrial Estate, Andheri East, Mumbai 400069
GSTIN: 27AABCA5566B1Z2
State: Maharashtra (Code: 27)

Invoice No: SIF/2026/099
Date: 12-10-2026
Place of Supply: 27-Maharashtra

Item Description              HSN     Qty  Rate      Taxable Value   IGST(18%)  Total
High Tensile Hex Bolts M12    7318    100  50.00     5,000.00        900.00     5,900.00

Taxable Value: ₹5,000.00
IGST (18%): ₹900.00
Total Invoice Value: ₹5,900.00
`;

  it('extracts basic GSTIN, invoice number, and amounts via regex', () => {
    const result = extractWithOfflineFallback(sampleOcrText);

    expect(result.supplier_gstin?.value).toBe('24AAACS1122C1Z4');
    expect(result.buyer_gstin?.value).toBe('27AABCA5566B1Z2');
    expect(result.invoice_no?.value).toBe('SIF/2026/099');
    expect(result.invoice_date?.value).toBe('2026-10-12');
    expect(result.taxable_value?.value).toBe(5000);
    expect(result.igst?.value).toBe(900);
    expect(result.total?.value).toBe(5900);
  });

  it('always marks low_confidence=true and needs_review=true', () => {
    const result = extractWithOfflineFallback(sampleOcrText);

    expect(result.low_confidence).toBe(true);
    expect(result.needs_review).toBe(true);
    expect(result.confidence).toBe(DEFAULT_OFFLINE_CONFIDENCE);
    expect(result.extraction_method).toBe('offline_regex');

    const lowConfFlag = result.flags.find((f) => f.code === 'low_confidence');
    expect(lowConfFlag).toBeDefined();
    expect(lowConfFlag?.severity).toBe('warning');
  });

  it('runs all statutory validators and catches arithmetic/GST discrepancies', () => {
    const mismatchedText = `
TAX INVOICE
Fasteners Ltd
GSTIN: 24AAACS1122C1Z4
Invoice No: INV-101
Date: 12/10/2026
Taxable: 5,000.00
CGST: 450.00
SGST: 450.00
Total: 6,500.00
`;
    const result = extractWithOfflineFallback(mismatchedText);
    expect(result.low_confidence).toBe(true);
    // Should flag arithmetic mismatch because 5000 + 450 + 450 = 5900 != 6500
    const mathFlag = result.flags.find((f) => f.code === 'grand_total_mismatch' || f.code === 'totals_mismatch');
    expect(mathFlag).toBeDefined();
  });

  it('handles empty or noisy text gracefully without throwing', () => {
    const emptyResult = extractWithOfflineFallback('');
    expect(emptyResult.low_confidence).toBe(true);
    expect(emptyResult.needs_review).toBe(true);
    expect(emptyResult.total?.value === null || emptyResult.total?.value === 0).toBe(true);
    expect(emptyResult.flags.length).toBeGreaterThan(0);
  });
});
