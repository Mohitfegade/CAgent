import { describe, it, expect } from 'vitest';
import {
  lineItemEditSchema,
  invoiceEditPatchSchema,
  approveInvoiceInputSchema,
  rejectInvoiceInputSchema,
  batchApproveInputSchema,
  ownerResendInputSchema,
} from '../schema';

describe('Review Schemas', () => {
  describe('lineItemEditSchema', () => {
    it('validates a complete valid line item', () => {
      const validItem = {
        id: '11111111-1111-4111-8111-111111111111',
        line_no: 1,
        description: 'Office Chairs',
        hsn_code: '9403',
        quantity: 5,
        unit_price: 2000,
        taxable_value: 10000,
        gst_rate: 18,
        cgst_amount: 900,
        sgst_amount: 900,
        igst_amount: 0,
        cess_amount: 0,
        total_amount: 11800,
      };

      const result = lineItemEditSchema.safeParse(validItem);
      expect(result.success).toBe(true);
    });

    it('accepts optional / null hsn_code and quantities', () => {
      const item = {
        line_no: 2,
        description: 'Consulting Service',
        hsn_code: null,
        quantity: null,
        unit_price: null,
        taxable_value: 50000,
        gst_rate: 18,
        total_amount: 59000,
      };

      const result = lineItemEditSchema.safeParse(item);
      expect(result.success).toBe(true);
    });

    it('accepts line item unit strings such as KGS, BOX, LTR and rejects overly long units', () => {
      const itemWithUnit = {
        line_no: 1,
        description: 'Cotton Fabric',
        quantity: 25,
        unit: 'MTR',
        taxable_value: 25000,
        gst_rate: 5,
        total_amount: 26250,
      };
      const parsed = lineItemEditSchema.safeParse(itemWithUnit);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.unit).toBe('MTR');
      }

      const badUnit = { ...itemWithUnit, unit: 'X'.repeat(40) };
      expect(lineItemEditSchema.safeParse(badUnit).success).toBe(false);
    });

    it('rejects description shorter than 1 character', () => {
      const item = {
        line_no: 1,
        description: '',
        taxable_value: 100,
        gst_rate: 18,
        total_amount: 118,
      };

      const result = lineItemEditSchema.safeParse(item);
      expect(result.success).toBe(false);
    });

    it('rejects invalid HSN codes (not 4-8 numeric digits)', () => {
      const item = {
        line_no: 1,
        description: 'Widget',
        hsn_code: '12', // too short (< 4)
        taxable_value: 100,
        gst_rate: 18,
        total_amount: 118,
      };

      const result = lineItemEditSchema.safeParse(item);
      expect(result.success).toBe(false);

      const itemWithLetters = {
        ...item,
        hsn_code: '9983AB',
      };
      expect(lineItemEditSchema.safeParse(itemWithLetters).success).toBe(false);
    });
  });

  describe('invoiceEditPatchSchema', () => {
    it('validates a full invoice patch payload', () => {
      const patch = {
        supplier_name: 'Tata Steel Ltd',
        supplier_gstin: '27AAACT2727Q1ZW',
        supplier_id: '22222222-2222-4222-8222-222222222222',
        invoice_no: 'INV-2026-001',
        invoice_date: '2026-11-10',
        place_of_supply: '27',
        taxable_value: 100000,
        cgst: 9000,
        sgst: 9000,
        igst: 0,
        cess: 0,
        round_off: 0,
        total: 118000,
        line_items: [
          {
            line_no: 1,
            description: 'Steel Rods',
            hsn_code: '7214',
            taxable_value: 100000,
            gst_rate: 18,
            total_amount: 118000,
          },
        ],
      };

      const result = invoiceEditPatchSchema.safeParse(patch);
      expect(result.success).toBe(true);
    });

    it('validates partial edit patches', () => {
      const partialPatch = {
        invoice_no: 'INV-UPDATED',
        total: 5500,
      };

      const result = invoiceEditPatchSchema.safeParse(partialPatch);
      expect(result.success).toBe(true);
    });

    it('rejects invalid invoice_date format', () => {
      const badPatch = {
        invoice_date: '10/11/2026', // not YYYY-MM-DD
      };

      const result = invoiceEditPatchSchema.safeParse(badPatch);
      expect(result.success).toBe(false);
    });

    it('rejects invalid place_of_supply format', () => {
      const badPatch = {
        place_of_supply: '270', // not 2 digits
      };

      const result = invoiceEditPatchSchema.safeParse(badPatch);
      expect(result.success).toBe(false);
    });
  });

  describe('approveInvoiceInputSchema', () => {
    it('validates valid invoiceId and expectedVersion', () => {
      const valid = {
        invoiceId: '33333333-3333-4333-8333-333333333333',
        expectedVersion: 1,
      };
      expect(approveInvoiceInputSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects non-positive version', () => {
      const invalid = {
        invoiceId: '33333333-3333-4333-8333-333333333333',
        expectedVersion: 0,
      };
      expect(approveInvoiceInputSchema.safeParse(invalid).success).toBe(false);
    });
  });

  describe('rejectInvoiceInputSchema', () => {
    it('validates reason with at least 1 character and positive expectedVersion', () => {
      const valid = {
        invoiceId: '33333333-3333-4333-8333-333333333333',
        reason: 'Image is blurred, cannot read invoice total',
        expectedVersion: 1,
      };
      expect(rejectInvoiceInputSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects empty reason string', () => {
      const invalid = {
        invoiceId: '33333333-3333-4333-8333-333333333333',
        reason: '   ',
        expectedVersion: 1,
      };
      expect(rejectInvoiceInputSchema.safeParse(invalid).success).toBe(false);
    });

    it('rejects missing or non-positive expectedVersion', () => {
      expect(
        rejectInvoiceInputSchema.safeParse({
          invoiceId: '33333333-3333-4333-8333-333333333333',
          reason: 'Illegible',
        }).success
      ).toBe(false);

      expect(
        rejectInvoiceInputSchema.safeParse({
          invoiceId: '33333333-3333-4333-8333-333333333333',
          reason: 'Illegible',
          expectedVersion: 0,
        }).success
      ).toBe(false);

      expect(
        rejectInvoiceInputSchema.safeParse({
          invoiceId: '33333333-3333-4333-8333-333333333333',
          reason: 'Illegible',
          expectedVersion: -2,
        }).success
      ).toBe(false);
    });
  });

  describe('ownerResendInputSchema', () => {
    it('validates clientId, originalDocumentId, replacementDocumentId, and optional ownerNote', () => {
      const valid = {
        clientId: '11111111-1111-4111-8111-111111111111',
        originalDocumentId: '22222222-2222-4222-8222-222222222222',
        replacementDocumentId: '33333333-3333-4333-8333-333333333333',
        ownerNote: 'Attached scanned PDF with clean numbers',
      };
      expect(ownerResendInputSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects invalid UUIDs in resend payload', () => {
      const invalid = {
        clientId: '11111111-1111-4111-8111-111111111111',
        originalDocumentId: 'not-a-uuid',
        replacementDocumentId: '33333333-3333-4333-8333-333333333333',
      };
      expect(ownerResendInputSchema.safeParse(invalid).success).toBe(false);
    });
  });

  describe('batchApproveInputSchema', () => {
    it('validates clientId and caps limit at 50', () => {
      const valid = {
        clientId: '44444444-4444-4444-8444-444444444444',
        limit: 25,
      };
      expect(batchApproveInputSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects limit over 50', () => {
      const invalid = {
        clientId: '44444444-4444-4444-8444-444444444444',
        limit: 51,
      };
      expect(batchApproveInputSchema.safeParse(invalid).success).toBe(false);
    });
  });
});
