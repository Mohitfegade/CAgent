import { describe, it, expect } from 'vitest';
import {
  detectIllegibleFlags,
  ILLEGIBLE_CONFIDENCE_THRESHOLD,
  validateInvoice,
} from '../validate';
import type { ExtractedInvoiceRaw } from '../types';

const EXPECTED_MESSAGE =
  'Bill scan could not be read clearly; please upload a sharper photo or enter details manually';

describe('Illegible Scan Detection (detectIllegibleFlags & validateInvoice)', () => {
  it('emits critical illegible flag when all key fields are empty/missing/null/0', () => {
    const emptyPlain = {
      invoice_no: '',
      invoice_date: null,
      supplier_gstin: undefined,
      taxable_value: 0,
      total: 0,
    };

    const flags = detectIllegibleFlags(emptyPlain);
    expect(flags).toEqual([
      {
        code: 'illegible',
        severity: 'critical',
        field: 'document',
        message: EXPECTED_MESSAGE,
      },
    ]);
  });

  it('emits critical illegible flag when FieldWithEvidence key fields are null/0 even with high confidence', () => {
    const allNullEvidence: ExtractedInvoiceRaw = {
      supplier_gstin: { value: null, confidence: 0.8 },
      invoice_no: { value: null, confidence: 0.8 },
      invoice_date: { value: null, confidence: 0.8 },
      taxable_value: { value: 0, confidence: 0.8 },
      total: { value: 0, confidence: 0.8 },
      line_items: [],
    };

    const flags = detectIllegibleFlags(allNullEvidence);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({
      code: 'illegible',
      severity: 'critical',
      field: 'document',
      message: EXPECTED_MESSAGE,
    });
  });

  it('emits critical illegible flag when average field confidence is below 0.45 even with garbled non-empty values', () => {
    const blurryInvoice: ExtractedInvoiceRaw = {
      supplier_name: { value: null, confidence: 0.12 },
      supplier_gstin: { value: '27XXXXX??????', confidence: 0.15 },
      invoice_no: { value: 'INV-?', confidence: 0.2 },
      invoice_date: { value: null, confidence: 0.1 },
      taxable_value: { value: 1000, confidence: 0.3 },
      total: { value: 1180, confidence: 0.25 },
      line_items: [],
    };

    const flags = detectIllegibleFlags(blurryInvoice);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toEqual({
      code: 'illegible',
      severity: 'critical',
      field: 'document',
      message: EXPECTED_MESSAGE,
    });
  });

  it('does not emit illegible flag when average confidence meets or exceeds threshold (0.45) and key fields exist', () => {
    const readableEnough: ExtractedInvoiceRaw = {
      supplier_gstin: { value: '27AAPFU0939F1ZV', confidence: ILLEGIBLE_CONFIDENCE_THRESHOLD },
      invoice_no: { value: 'INV-100', confidence: 0.5 },
      invoice_date: { value: '2024-10-10', confidence: 0.5 },
      taxable_value: { value: 1000, confidence: 0.5 },
      total: { value: 1180, confidence: 0.5 },
      line_items: [],
    };

    expect(detectIllegibleFlags(readableEnough)).toEqual([]);
  });

  it('does not emit illegible flag for plain records without confidence scores when key fields are present', () => {
    const plainRecord = {
      invoice_no: 'INV-001',
      invoice_date: '2024-10-10',
      supplier_gstin: '27AAPFU0939F1ZV',
      taxable_value: 1000,
      total: 1180,
    };

    expect(detectIllegibleFlags(plainRecord)).toEqual([]);
  });

  it('includes line item confidences when evaluating average confidence', () => {
    const blurryWithLines: ExtractedInvoiceRaw = {
      invoice_no: { value: 'INV-9', confidence: 0.4 },
      taxable_value: { value: 100, confidence: 0.4 },
      total: { value: 118, confidence: 0.4 },
      line_items: [
        {
          item_description: { value: '???', confidence: 0.2 },
          taxable_value: { value: 100, confidence: 0.2 },
          gst_rate: { value: 18, confidence: 0.2 },
          total_amount: { value: 118, confidence: 0.2 },
        },
      ],
    };

    const flags = detectIllegibleFlags(blurryWithLines);
    expect(flags).toHaveLength(1);
    expect(flags[0].code).toBe('illegible');
  });

  it('wires detectIllegibleFlags into validateInvoice automatically', () => {
    const illegibleRaw: ExtractedInvoiceRaw = {
      supplier_gstin: { value: '27XXXXX??????', confidence: 0.15 },
      invoice_no: { value: null, confidence: 0.1 },
      invoice_date: { value: null, confidence: 0.1 },
      taxable_value: { value: null, confidence: 0.15 },
      total: { value: null, confidence: 0.12 },
      line_items: [],
    };

    const flags = validateInvoice(illegibleRaw);
    const illegibleFlag = flags.find((f) => f.code === 'illegible');
    expect(illegibleFlag).toEqual({
      code: 'illegible',
      severity: 'critical',
      field: 'document',
      message: EXPECTED_MESSAGE,
    });
  });

  it('does not emit illegible in validateInvoice for a normal readable invoice', () => {
    const validRaw: ExtractedInvoiceRaw = {
      supplier_gstin: { value: '27AAPFU0939F1ZV', confidence: 0.99 },
      buyer_gstin: { value: '27AAAAA0000A1Z5', confidence: 0.99 },
      invoice_no: { value: 'INV-2024-01', confidence: 0.99 },
      invoice_date: { value: '2024-10-15', confidence: 0.99 },
      place_of_supply: { value: '27', confidence: 0.99 },
      is_tax_invoice: { value: true, confidence: 0.99 },
      taxable_value: { value: 1000, confidence: 0.99 },
      cgst: { value: 90, confidence: 0.99 },
      sgst: { value: 90, confidence: 0.99 },
      igst: { value: 0, confidence: 0.99 },
      total: { value: 1180, confidence: 0.99 },
      line_items: [
        {
          item_description: { value: 'Widgets', confidence: 0.99 },
          hsn_code: { value: '8482', confidence: 0.99 },
          taxable_value: { value: 1000, confidence: 0.99 },
          gst_rate: { value: 18, confidence: 0.99 },
          cgst_amount: { value: 90, confidence: 0.99 },
          sgst_amount: { value: 90, confidence: 0.99 },
          total_amount: { value: 1180, confidence: 0.99 },
        },
      ],
    };

    const flags = validateInvoice(validRaw, validRaw.line_items, {
      currentDate: '2024-11-01',
    });
    expect(flags.some((f) => f.code === 'illegible')).toBe(false);
  });
});
