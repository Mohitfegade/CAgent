import { describe, it, expect } from 'vitest';
import { revalidateInvoiceEdits, type RevalidateInput } from '../revalidate';
import { ACCEPT_CONFIDENCE } from '@/lib/extraction/thresholds';
import { calculateGstinChecksum } from '@/lib/gst/gstin';

describe('Server-side Invoice Revalidation (revalidateInvoiceEdits)', () => {
  const karnatakaCompanyGstin = '29AABCC1234C1Z' + calculateGstinChecksum('29AABCC1234C1Z');

  // Baseline clean intra-state invoice
  const createCleanInput = (): RevalidateInput => ({
    invoice: {
      invoice_no: 'INV-2026-001',
      invoice_date: '2026-10-15',
      place_of_supply: '27',
      supplier_gstin: '27AAPFU0939F1ZV', // Maharashtra
      buyer_gstin: '27AABCU9603R1ZM', // Maharashtra, Company (PAN 4th char = 'C')
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 1180,
      is_tax_invoice: true,
    },
    line_items: [
      {
        line_no: 1,
        description: 'Professional Services',
        hsn_code: '998311',
        quantity: 1,
        unit_price: 1000,
        taxable_value: 1000,
        gst_rate: 18,
        cgst_amount: 90,
        sgst_amount: 90,
        igst_amount: 0,
        cess_amount: 0,
        total_amount: 1180,
      },
    ],
    clientContext: {
      gstin: '27AABCU9603R1ZM',
      constitution: 'company',
    },
    options: {
      currentDate: '2026-11-01',
    },
  });

  describe('1. Clean Invoice Edits', () => {
    it('produces 0 flags, 1.0 confidence (>= 0.92), and routes to status "draft"', () => {
      const input = createCleanInput();
      const result = revalidateInvoiceEdits(input);

      expect(result.flags).toEqual([]);
      expect(result.confidence).toBeGreaterThanOrEqual(ACCEPT_CONFIDENCE);
      expect(result.confidence).toBe(1.0);
      expect(result.status).toBe('draft');
      expect(result.hasCriticalFlags).toBe(false);
      expect(result.gstinRepair).toBeNull();
    });

    it('handles clean inter-state supply with IGST without flags', () => {
      const input = createCleanInput();
      input.invoice.place_of_supply = '29'; // Karnataka
      input.invoice.buyer_gstin = karnatakaCompanyGstin;
      input.clientContext = {
        gstin: karnatakaCompanyGstin,
        constitution: 'company',
      };
      input.invoice.cgst = 0;
      input.invoice.sgst = 0;
      input.invoice.igst = 180;

      input.line_items![0].cgst_amount = 0;
      input.line_items![0].sgst_amount = 0;
      input.line_items![0].igst_amount = 180;

      const result = revalidateInvoiceEdits(input);

      expect(result.flags).toEqual([]);
      expect(result.confidence).toBe(1.0);
      expect(result.status).toBe('draft');
      expect(result.hasCriticalFlags).toBe(false);
    });

    it('works when line_items is omitted but header is arithmetic-balanced', () => {
      const input = createCleanInput();
      delete input.line_items;

      const result = revalidateInvoiceEdits(input);

      expect(result.flags).toEqual([]);
      expect(result.confidence).toBeGreaterThanOrEqual(ACCEPT_CONFIDENCE);
      expect(result.status).toBe('draft');
      expect(result.hasCriticalFlags).toBe(false);
    });
  });

  describe('2. Invalid GSTIN Validation & Status Routing', () => {
    it('produces supplier_gstin_invalid, penalizes confidence, and routes to "needs_review"', () => {
      const input = createCleanInput();
      // Corrupt checksum digit of valid GSTIN (ends in ZV -> ZZ)
      input.invoice.supplier_gstin = '27AAPFU0939F1ZZ';

      const result = revalidateInvoiceEdits(input);

      const invalidFlag = result.flags.find((f) => f.code === 'supplier_gstin_invalid');
      expect(invalidFlag).toBeDefined();
      expect(invalidFlag?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.confidence).toBeLessThan(ACCEPT_CONFIDENCE);
      expect(result.confidence).toBe(0.75); // 1.0 - 0.25 penalty
      expect(result.status).toBe('needs_review');
    });

    it('produces supplier_gstin_missing when supplier GSTIN is null or empty', () => {
      const input = createCleanInput();
      input.invoice.supplier_gstin = '';

      const result = revalidateInvoiceEdits(input);

      const missingFlag = result.flags.find((f) => f.code === 'supplier_gstin_missing');
      expect(missingFlag).toBeDefined();
      expect(missingFlag?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
    });

    it('flags buyer_gstin_mismatch when buyer GSTIN does not match client context', () => {
      const input = createCleanInput();
      input.invoice.buyer_gstin = '27GSPCS1234F1Z5'; // valid GSTIN but differs from client context
      input.clientContext = {
        gstin: '27AABCU9603R1ZM',
        constitution: 'company',
      };

      const result = revalidateInvoiceEdits(input);

      const mismatchFlag = result.flags.find((f) => f.code === 'buyer_gstin_mismatch');
      expect(mismatchFlag).toBeDefined();
      expect(mismatchFlag?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
    });
  });

  describe('3. Arithmetic Edit Mismatches', () => {
    it('raises line_math_mismatch when line taxable * rate does not equal line taxes', () => {
      const input = createCleanInput();
      // 1000 * 18% = 180, but line amounts set to 50 + 50 = 100 (diff = 80 > MONEY_TOLERANCE_LINE 1.0)
      input.line_items![0].cgst_amount = 50;
      input.line_items![0].sgst_amount = 50;
      // Also adjust invoice taxes to keep totals balanced and isolate line_math_mismatch
      input.invoice.cgst = 50;
      input.invoice.sgst = 50;
      input.invoice.total = 1100;
      input.line_items![0].total_amount = 1100;

      const result = revalidateInvoiceEdits(input);

      const lineMathFlag = result.flags.find((f) => f.code === 'line_math_mismatch');
      expect(lineMathFlag).toBeDefined();
      expect(lineMathFlag?.severity).toBe('warning');
      expect(result.confidence).toBe(0.95); // 1.0 - 0.05
    });

    it('raises totals_mismatch when line taxable sum does not match invoice taxable amount', () => {
      const input = createCleanInput();
      // Invoice taxable is 2000, but line taxable is 1000
      input.invoice.taxable_value = 2000;
      input.invoice.total = 2180;

      const result = revalidateInvoiceEdits(input);

      const totalsFlag = result.flags.find((f) => f.code === 'totals_mismatch');
      expect(totalsFlag).toBeDefined();
      expect(totalsFlag?.severity).toBe('warning');
    });

    it('raises grand_total_mismatch when taxable + taxes + round_off does not equal total', () => {
      const input = createCleanInput();
      // 1000 + 90 + 90 = 1180, but total is edited to 1500 (diff = 320 > 2.0)
      input.invoice.total = 1500;

      const result = revalidateInvoiceEdits(input);

      const grandTotalFlag = result.flags.find((f) => f.code === 'grand_total_mismatch');
      expect(grandTotalFlag).toBeDefined();
      expect(grandTotalFlag?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
      expect(result.confidence).toBe(0.75); // 1.0 - 0.25
    });
  });

  describe('4. Inter-state vs Intra-state State Tax Type Mismatch', () => {
    it('triggers state_tax_type_mismatch when intra-state supply erroneously charges IGST', () => {
      const input = createCleanInput();
      // Supplier state = 27 (Maharashtra), POS = 27 (Intra-state)
      // Erroneously charged IGST 180 instead of CGST + SGST
      input.invoice.cgst = 0;
      input.invoice.sgst = 0;
      input.invoice.igst = 180;

      const result = revalidateInvoiceEdits(input);

      const stateMismatch = result.flags.find((f) => f.code === 'state_tax_type_mismatch');
      expect(stateMismatch).toBeDefined();
      expect(stateMismatch?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
    });

    it('triggers state_tax_type_mismatch when inter-state supply erroneously charges CGST/SGST', () => {
      const input = createCleanInput();
      // Supplier state = 27 (Maharashtra), POS = 29 (Karnataka) -> Inter-state!
      input.invoice.place_of_supply = '29';
      input.invoice.buyer_gstin = '29AAAAA0000A1ZY';
      input.clientContext = {
        gstin: '29AAAAA0000A1ZY',
        constitution: 'company',
      };
      // Erroneously charged CGST + SGST instead of IGST
      input.invoice.cgst = 90;
      input.invoice.sgst = 90;
      input.invoice.igst = 0;

      const result = revalidateInvoiceEdits(input);

      const stateMismatch = result.flags.find((f) => f.code === 'state_tax_type_mismatch');
      expect(stateMismatch).toBeDefined();
      expect(stateMismatch?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
    });

    it('triggers state_tax_type_mismatch for intra-state when CGST is charged without SGST', () => {
      const input = createCleanInput();
      // Intra-state requires both CGST and SGST
      input.invoice.cgst = 180;
      input.invoice.sgst = 0;
      input.invoice.igst = 0;
      input.line_items![0].cgst_amount = 180;
      input.line_items![0].sgst_amount = 0;

      const result = revalidateInvoiceEdits(input);

      const stateMismatch = result.flags.find((f) => f.code === 'state_tax_type_mismatch');
      expect(stateMismatch).toBeDefined();
      expect(stateMismatch?.severity).toBe('critical');
    });
  });

  describe('5. Error Correction Workflow', () => {
    it('clears flags, raises confidence from 0.75 to 1.0, and transitions status from needs_review to draft', () => {
      // Step A: Invoice starts with a critical error (invalid supplier GSTIN)
      const input = createCleanInput();
      input.invoice.supplier_gstin = '27AAPFU0939F1ZZ'; // invalid

      const initialResult = revalidateInvoiceEdits(input);
      expect(initialResult.flags.length).toBeGreaterThan(0);
      expect(initialResult.hasCriticalFlags).toBe(true);
      expect(initialResult.confidence).toBe(0.75);
      expect(initialResult.status).toBe('needs_review');

      // Step B: User fixes the supplier GSTIN in the editor
      input.invoice.supplier_gstin = '27AAPFU0939F1ZV'; // valid

      const correctedResult = revalidateInvoiceEdits(input);
      expect(correctedResult.flags).toEqual([]);
      expect(correctedResult.hasCriticalFlags).toBe(false);
      expect(correctedResult.confidence).toBe(1.0);
      expect(correctedResult.status).toBe('draft');
    });

    it('clears grand_total_mismatch and promotes to draft after editing total', () => {
      const input = createCleanInput();
      input.invoice.total = 9999; // wrong total

      const badResult = revalidateInvoiceEdits(input);
      expect(badResult.hasCriticalFlags).toBe(true);
      expect(badResult.status).toBe('needs_review');

      // Correct total
      input.invoice.total = 1180;
      const fixedResult = revalidateInvoiceEdits(input);
      expect(fixedResult.flags).toEqual([]);
      expect(fixedResult.status).toBe('draft');
      expect(fixedResult.confidence).toBe(1.0);
    });
  });

  describe('6. GSTIN Repair Suggestion (Letter "O" -> Digit "0")', () => {
    it('generates a repair suggestion when OCR misreads digit "0" as letter "O"', () => {
      const input = createCleanInput();
      // Valid GSTIN: 27AAPFU0939F1ZV
      // Corrupt digit '0' at index 7 to letter 'O': 27AAPFUO939F1ZV
      const corruptedGstin = '27AAPFUO939F1ZV';
      input.invoice.supplier_gstin = corruptedGstin;

      const result = revalidateInvoiceEdits(input);

      // Should suggest the repaired valid GSTIN
      expect(result.gstinRepair).toEqual({
        original: corruptedGstin,
        suggested: '27AAPFU0939F1ZV',
      });

      // Flags still indicate invalid GSTIN as submitted by client
      expect(result.flags.some((f) => f.code === 'supplier_gstin_invalid')).toBe(true);
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
    });

    it('uses knownSuppliers list to disambiguate look-alikes when provided', () => {
      const input = createCleanInput();
      const corruptedGstin = '27AAPFUO939F12V'; // corrupted '0' -> 'O' and 'Z' -> '2'
      input.invoice.supplier_gstin = corruptedGstin;
      input.knownSuppliers = ['27AAPFU0939F1ZV'];

      const result = revalidateInvoiceEdits(input);

      expect(result.gstinRepair).toEqual({
        original: corruptedGstin,
        suggested: '27AAPFU0939F1ZV',
      });
    });

    it('returns gstinRepair null when the GSTIN is already fully valid', () => {
      const input = createCleanInput();
      input.invoice.supplier_gstin = '27AAPFU0939F1ZV';

      const result = revalidateInvoiceEdits(input);
      expect(result.gstinRepair).toBeNull();
    });
  });

  describe('7. Statutory & Document Consistency Revalidation', () => {
    it('flags not_a_tax_invoice when is_tax_invoice is false or is_bill_of_supply is true', () => {
      const input = createCleanInput();
      input.invoice.is_tax_invoice = false;
      input.invoice.is_bill_of_supply = true;

      const result = revalidateInvoiceEdits(input);

      const notTaxFlag = result.flags.find((f) => f.code === 'not_a_tax_invoice');
      expect(notTaxFlag).toBeDefined();
      expect(notTaxFlag?.severity).toBe('critical');
      expect(result.hasCriticalFlags).toBe(true);
      expect(result.status).toBe('needs_review');
    });

    it('flags invoice_no_missing when invoice number is empty', () => {
      const input = createCleanInput();
      input.invoice.invoice_no = '   ';

      const result = revalidateInvoiceEdits(input);

      const missingNoFlag = result.flags.find((f) => f.code === 'invoice_no_missing');
      expect(missingNoFlag).toBeDefined();
      expect(missingNoFlag?.severity).toBe('critical');
      expect(result.status).toBe('needs_review');
    });

    it('flags date_in_future when invoice date is past current reference date', () => {
      const input = createCleanInput();
      input.options = { currentDate: '2026-10-01' };
      input.invoice.invoice_date = '2026-10-15'; // 14 days in future

      const result = revalidateInvoiceEdits(input);

      const futureFlag = result.flags.find((f) => f.code === 'date_in_future');
      expect(futureFlag).toBeDefined();
      expect(futureFlag?.severity).toBe('critical');
      expect(result.status).toBe('needs_review');
    });

    it('flags unusual_tax_rate when line item has an irregular tax rate', () => {
      const input = createCleanInput();
      input.line_items![0].gst_rate = 17; // non-standard rate

      const result = revalidateInvoiceEdits(input);

      const rateFlag = result.flags.find((f) => f.code === 'unusual_tax_rate');
      expect(rateFlag).toBeDefined();
      expect(rateFlag?.severity).toBe('warning');
    });

    it('flags hsn_missing when line item lacks HSN code', () => {
      const input = createCleanInput();
      input.line_items![0].hsn_code = null;

      const result = revalidateInvoiceEdits(input);

      const hsnFlag = result.flags.find((f) => f.code === 'hsn_missing');
      expect(hsnFlag).toBeDefined();
      expect(hsnFlag?.severity).toBe('warning');
    });
  });
});
