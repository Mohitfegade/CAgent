import { describe, it, expect } from 'vitest';
import {
  parseAndValidateSalesCsv,
  parseCsvText,
  autoDetectColumnMapping,
  resolveColumnMapping,
  validateGstinChecksum,
  normalizePlaceOfSupply,
  normalizeInvoiceDate,
  getStatutoryGstRates,
  isStatutoryGstRate,
} from '../import-csv';

describe('Sales CSV Import & Validation Engine', () => {
  // Test Client GSTIN (27 = Maharashtra)
  const clientGstin = '27AAPFU0939F1ZV';

  describe('RFC 4180 CSV Parsing', () => {
    it('handles commas inside quotes, CRLF newlines, and quoted fields', () => {
      const csv = 'invoice_no,taxable_value,buyer_name\r\nINV-001,"10,000.00","Acme, Inc."\r\nINV-002,"5,000.50","Global ""Trade"" Ltd"';
      const { headers, rows } = parseCsvText(csv);

      expect(headers).toEqual(['invoice_no', 'taxable_value', 'buyer_name']);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toEqual(['INV-001', '10,000.00', 'Acme, Inc.']);
      expect(rows[1]).toEqual(['INV-002', '5,000.50', 'Global "Trade" Ltd']);
    });

    it('skips empty rows cleanly', () => {
      const csv = 'invoice_no,invoice_date\nINV-1,2026-04-15\n\n\nINV-2,2026-04-16\n';
      const { rows } = parseCsvText(csv);
      expect(rows).toHaveLength(2);
    });
  });

  describe('Column Detection & Mapping', () => {
    it('auto-detects various alias permutations', () => {
      const headers = ['Bill No', 'Date', 'Customer GSTIN', 'Party Name', 'POS', 'Taxable Amt', 'GST Rate', 'HSN/SAC', 'Quantity', 'Units', 'Document Type'];
      const mapping = autoDetectColumnMapping(headers);

      expect(mapping.invoice_no).toBe('Bill No');
      expect(mapping.invoice_date).toBe('Date');
      expect(mapping.buyer_gstin).toBe('Customer GSTIN');
      expect(mapping.buyer_name).toBe('Party Name');
      expect(mapping.place_of_supply).toBe('POS');
      expect(mapping.taxable_value).toBe('Taxable Amt');
      expect(mapping.tax_rate).toBe('GST Rate');
      expect(mapping.hsn).toBe('HSN/SAC');
      expect(mapping.qty).toBe('Quantity');
      expect(mapping.unit).toBe('Units');
      expect(mapping.doc_type).toBe('Document Type');
    });

    it('allows custom override of column mapping', () => {
      const headers = ['MyCustomInv', 'MyDate', 'Amt', 'Rate', 'State'];
      const userMapping = {
        invoice_no: 'MyCustomInv',
        invoice_date: 'MyDate',
        taxable_value: 'Amt',
        tax_rate: 'Rate',
        place_of_supply: 'State',
      };
      const resolved = resolveColumnMapping(headers, userMapping);

      expect(resolved.invoice_no).toBe('MyCustomInv');
      expect(resolved.invoice_date).toBe('MyDate');
      expect(resolved.taxable_value).toBe('Amt');
      expect(resolved.tax_rate).toBe('Rate');
      expect(resolved.place_of_supply).toBe('State');
    });
  });

  describe('Place of Supply & Date Normalization', () => {
    it('normalizes 2-digit codes and state names to official 2-digit codes', () => {
      expect(normalizePlaceOfSupply('27')?.code).toBe('27');
      expect(normalizePlaceOfSupply('7')?.code).toBe('07');
      expect(normalizePlaceOfSupply('Maharashtra')?.code).toBe('27');
      expect(normalizePlaceOfSupply('Gujarat')?.code).toBe('24');
      expect(normalizePlaceOfSupply('Delhi')?.code).toBe('07');
      expect(normalizePlaceOfSupply('Karnataka')?.code).toBe('29');
      expect(normalizePlaceOfSupply('27 - Maharashtra')?.code).toBe('27');
      expect(normalizePlaceOfSupply('InvalidState')).toBeNull();
    });

    it('normalizes dates from DD/MM/YYYY and YYYY-MM-DD to ISO YYYY-MM-DD', () => {
      expect(normalizeInvoiceDate('15/04/2026')).toBe('2026-04-15');
      expect(normalizeInvoiceDate('15-04-2026')).toBe('2026-04-15');
      expect(normalizeInvoiceDate('2026-04-15')).toBe('2026-04-15');
      expect(normalizeInvoiceDate('2026/04/15')).toBe('2026-04-15');
      expect(normalizeInvoiceDate('31/02/2026')).toBeNull(); // Invalid Feb 31
      expect(normalizeInvoiceDate('not-a-date')).toBeNull();
    });
  });

  describe('Rate Validation Against Statutory Rules Table', () => {
    it('loads statutory rates from data-driven registry', () => {
      const rates = getStatutoryGstRates();
      // Must contain statutory rates 0, 0.25, 3, 5, 12, 18, 28, 40
      expect(rates).toContain(0);
      expect(rates).toContain(0.25);
      expect(rates).toContain(3);
      expect(rates).toContain(5);
      expect(rates).toContain(12);
      expect(rates).toContain(18);
      expect(rates).toContain(28);
      expect(rates).toContain(40);
    });

    it('accepts statutory rates and rejects arbitrary non-statutory rates', () => {
      expect(isStatutoryGstRate(18)).toBe(true);
      expect(isStatutoryGstRate(5)).toBe(true);
      expect(isStatutoryGstRate(0.25)).toBe(true);
      expect(isStatutoryGstRate(17)).toBe(false); // 17% is invalid
      expect(isStatutoryGstRate(15)).toBe(false); // 15% is invalid
    });

    it('emits clear error message for invalid GST rate in CSV', () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-100,15/04/2026,27,10000,17`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('Row 2: Tax rate 17% is not a recognized statutory GST rate');
    });
  });

  describe('Buyer GSTIN Checksum Validation', () => {
    it('validates correct Luhn Mod-36 checksums', () => {
      // Valid synthetic GSTIN with checksum 'V'
      expect(validateGstinChecksum('27AAPFU0939F1ZV')).toBe(true);
      // Valid synthetic Delhi GSTIN (ends in 4)
      expect(validateGstinChecksum('07AAAAA0000A1Z4')).toBe(true);
    });

    it('rejects tampered / invalid checksums', () => {
      // Last char tampered from 'V' to 'Z'
      expect(validateGstinChecksum('27AAPFU0939F1ZZ')).toBe(false);
      // Tampered checksum '9'
      expect(validateGstinChecksum('27AAPFU0939F1Z9')).toBe(false);
    });

    it('emits clear checksum mismatch error in CSV import', () => {
      const csv = `invoice_no,invoice_date,buyer_gstin,place_of_supply,taxable_value,tax_rate
INV-101,15/04/2026,27AAPFU0939F1ZZ,27,10000,18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('Row 2: Invalid GSTIN \'27AAPFU0939F1ZZ\': checksum mismatch');
    });

    it('allows blank buyer GSTIN for B2C consumer invoices', () => {
      const csv = `invoice_no,invoice_date,buyer_gstin,buyer_name,place_of_supply,taxable_value,tax_rate
INV-102,15/04/2026,,Walk-in Customer,27,500,18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(1);
      expect(result.errors).toHaveLength(0);
      expect(result.validRows[0].buyerGstin).toBeNull();
      expect(result.validRows[0].buyerName).toBe('Walk-in Customer');
    });
  });

  describe('Intra-State vs Inter-State Tax Split Computation', () => {
    it('computes Intra-State split (CGST + SGST) when POS equals client state', () => {
      // Client state = 27 (Maharashtra), POS = 27 (Maharashtra) -> Intra-state
      // Taxable = 10,000, Rate = 18%
      // Expected: CGST = 900 (9%), SGST = 900 (9%), IGST = 0, Total = 11,800
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-INTRA,15/04/2026,27,10000,18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(1);
      const row = result.validRows[0];

      expect(row.isIntraState).toBe(true);
      expect(row.cgst).toBe(900.0);
      expect(row.sgst).toBe(900.0);
      expect(row.igst).toBe(0.0);
      expect(row.total).toBe(11800.0);
    });

    it('computes Inter-State split (IGST only) when POS differs from client state', () => {
      // Client state = 27 (Maharashtra), POS = 24 (Gujarat) -> Inter-state
      // Taxable = 10,000, Rate = 18%
      // Expected: IGST = 1800 (18%), CGST = 0, SGST = 0, Total = 11,800
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-INTER,15/04/2026,Gujarat,10000,18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(1);
      const row = result.validRows[0];

      expect(row.isIntraState).toBe(false);
      expect(row.placeOfSupply).toBe('24');
      expect(row.igst).toBe(1800.0);
      expect(row.cgst).toBe(0.0);
      expect(row.sgst).toBe(0.0);
      expect(row.total).toBe(11800.0);
    });

    it('applies exact half-up paise math without floating point drift', () => {
      // Taxable = 100.55, Rate = 18%
      // 100.55 * 9% = 9.0495 -> 9.05 paise rounding
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-DEC,15/04/2026,27,100.55,18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      const row = result.validRows[0];

      expect(row.cgst).toBe(9.05);
      expect(row.sgst).toBe(9.05);
      expect(row.total).toBe(118.65);
    });
  });

  describe('Credit Note & Document Type Handling', () => {
    it('correctly tags credit notes specified via doc_type column', () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate,doc_type
CN-001,15/04/2026,27,2000,18,credit_note`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(1);
      const row = result.validRows[0];

      expect(row.docType).toBe('credit_note');
      expect(row.taxableValue).toBe(2000.0);
      expect(row.cgst).toBe(180.0);
      expect(row.sgst).toBe(180.0);
      expect(result.summary.creditNotesCount).toBe(1);
      expect(result.summary.creditNotesTaxable).toBe(2000.0);
      expect(result.summary.creditNotesTax).toBe(360.0);
    });

    it('handles negative taxable values as credit notes and normalizes to non-negative', () => {
      // Inward CSV with -3000 representing a credit note
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
CN-NEG,15/04/2026,27,-3000,12`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(1);
      const row = result.validRows[0];

      expect(row.docType).toBe('credit_note');
      expect(row.taxableValue).toBe(3000.0);
      expect(row.cgst).toBe(180.0);
      expect(row.sgst).toBe(180.0);
      expect(row.total).toBe(3360.0);
      expect(result.summary.creditNotesCount).toBe(1);
    });

    it('correctly tags debit notes and bills of supply', () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate,doc_type
DN-001,15/04/2026,27,1000,18,debit_note
BOS-001,15/04/2026,27,500,0,bill_of_supply`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(2);
      expect(result.validRows[0].docType).toBe('debit_note');
      expect(result.validRows[1].docType).toBe('bill_of_supply');
      expect(result.validRows[1].cgst).toBe(0);
      expect(result.validRows[1].sgst).toBe(0);
    });
  });

  describe('Special Slabs & Formatting', () => {
    it('supports 0%, 0.25%, 3%, 5%, 28%, and 40% statutory rates', () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-NIL,15/04/2026,27,10000,0
INV-DIAMOND,15/04/2026,27,100000,0.25
INV-GOLD,15/04/2026,27,50000,3
INV-5,15/04/2026,27,20000,5
INV-28,15/04/2026,27,10000,28
INV-40,15/04/2026,27,10000,40`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(6);
      expect(result.errors).toHaveLength(0);

      // Gold: 50,000 * 1.5% CGST = 750, 1.5% SGST = 750
      const goldRow = result.validRows.find((r) => r.invoiceNo === 'INV-GOLD');
      expect(goldRow?.cgst).toBe(750.0);
      expect(goldRow?.sgst).toBe(750.0);

      // Diamond: 100,000 * 0.125% CGST = 125, SGST = 125
      const diamondRow = result.validRows.find((r) => r.invoiceNo === 'INV-DIAMOND');
      expect(diamondRow?.cgst).toBe(125.0);
      expect(diamondRow?.sgst).toBe(125.0);
    });

    it('handles formatted currency strings with symbols and commas', () => {
      const csv = `invoice_no,invoice_date,place_of_supply,taxable_value,tax_rate
INV-CURR,15/04/2026,27,"₹ 1,50,000.50",18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });
      expect(result.validRows).toHaveLength(1);
      expect(result.validRows[0].taxableValue).toBe(150000.5);
    });
  });

  describe('Batch Validation & Error Collection', () => {
    it('collects all errors across multiple invalid rows with exact row numbers', () => {
      const csv = `invoice_no,invoice_date,buyer_gstin,place_of_supply,taxable_value,tax_rate
INV-GOOD,15/04/2026,27AAPFU0939F1ZV,27,5000,18
,15/04/2026,27AAPFU0939F1ZV,27,5000,18
INV-BAD-DATE,99/99/9999,27AAPFU0939F1ZV,27,5000,18
INV-BAD-RATE,15/04/2026,27AAPFU0939F1ZV,27,5000,17
INV-BAD-POS,15/04/2026,27AAPFU0939F1ZV,Atlantis,5000,18
INV-BAD-GSTIN,15/04/2026,27AAPFU0939F1ZZ,27,5000,18`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin });

      expect(result.validRows).toHaveLength(1);
      expect(result.invalidRows).toHaveLength(5);
      expect(result.errors).toHaveLength(5);

      expect(result.errors.find((e) => e.row === 3)?.message).toContain('Invoice number is required');
      expect(result.errors.find((e) => e.row === 4)?.message).toContain('Invalid invoice date');
      expect(result.errors.find((e) => e.row === 5)?.message).toContain('Tax rate 17% is not a recognized statutory GST rate');
      expect(result.errors.find((e) => e.row === 6)?.message).toContain('Invalid Place of Supply');
      expect(result.errors.find((e) => e.row === 7)?.message).toContain('checksum mismatch');
    });
  });
});
