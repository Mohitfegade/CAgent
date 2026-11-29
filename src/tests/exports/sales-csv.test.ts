import { describe, it, expect } from 'vitest';
import {
  parseAndValidateSalesCsv,
  isStatutoryGstRate,
  getStatutoryGstRates,
  validateGstinChecksum,
  parseDocType,
  normalizePlaceOfSupply,
} from '@/lib/sales/import-csv';
import {
  computeTaxSplit,
  isValidGstRate,
  STATUTORY_GST_RATES,
  generateGstr1Json,
  type Gstr1ExportInput,
} from '@/lib/exports/gstr1-json';
import { generateImsActionSheet, type ImsSheetRecordInput } from '@/lib/exports/ims-sheet';

describe('Sales CSV Parsing & Statutory Business Rules (sales-csv.test.ts)', () => {
  const clientGstinMaharashtra = '27AAPFU0939F1ZV'; // State 27 (Maharashtra)

  // ---------------------------------------------------------------------------
  // 1. Intra-state vs Inter-state Tax Split
  // ---------------------------------------------------------------------------
  describe('1. Intra-state vs Inter-state Tax Split Rules', () => {
    it('applies intra-state split (50% CGST + 50% SGST, 0% IGST) when POS matches Client State (POS 27 vs Client 27)', () => {
      // 1. Test via computeTaxSplit helper
      const split = computeTaxSplit({
        txval: 10000,
        rt: 18,
        pos: '27',
        supplierGstin: clientGstinMaharashtra,
      });

      expect(split.isIntraState).toBe(true);
      expect(split.camt).toBe(900.0);
      expect(split.samt).toBe(900.0);
      expect(split.iamt).toBe(0.0);
      expect(split.csamt).toBe(0.0);

      // 2. Test via full Sales CSV ingestion
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-001,2026-04-10,27AAPFU0939F1ZV,Omkar Steels,27,10000,18,11800`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin: clientGstinMaharashtra });

      expect(result.validRows).toHaveLength(1);
      const row = result.validRows[0];
      expect(row.isIntraState).toBe(true);
      expect(row.placeOfSupply).toBe('27');
      expect(row.taxableValue).toBe(10000);
      expect(row.cgst).toBe(900);
      expect(row.sgst).toBe(900);
      expect(row.igst).toBe(0);
      expect(row.total).toBe(11800);
      expect(result.summary.intraStateCount).toBe(1);
      expect(result.summary.interStateCount).toBe(0);
    });

    it('applies inter-state split (100% IGST, 0% CGST, 0% SGST) when POS differs from Client State (POS 24 vs Client 27)', () => {
      // 1. Test via computeTaxSplit helper (Gujarat POS 24 vs Maharashtra Client 27)
      const split = computeTaxSplit({
        txval: 10000,
        rt: 18,
        pos: '24',
        supplierGstin: clientGstinMaharashtra,
      });

      expect(split.isIntraState).toBe(false);
      expect(split.iamt).toBe(1800.0);
      expect(split.camt).toBe(0.0);
      expect(split.samt).toBe(0.0);

      // 2. Test via full Sales CSV ingestion
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-002,2026-04-11,24AAACH6789K1Z4,Gujarat Petrochem,24,10000,18,11800`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin: clientGstinMaharashtra });

      expect(result.validRows).toHaveLength(1);
      const row = result.validRows[0];
      expect(row.isIntraState).toBe(false);
      expect(row.placeOfSupply).toBe('24');
      expect(row.taxableValue).toBe(10000);
      expect(row.cgst).toBe(0);
      expect(row.sgst).toBe(0);
      expect(row.igst).toBe(1800);
      expect(row.total).toBe(11800);
      expect(result.summary.intraStateCount).toBe(0);
      expect(result.summary.interStateCount).toBe(1);
    });

    it('correctly derives inter-state split for other states (Karnataka 29, Delhi 07)', () => {
      // Karnataka POS 29 vs Client 27
      const splitKarnataka = computeTaxSplit({
        txval: 20000,
        rt: 12,
        pos: '29',
        supplierGstin: clientGstinMaharashtra,
      });
      expect(splitKarnataka.isIntraState).toBe(false);
      expect(splitKarnataka.iamt).toBe(2400.0);
      expect(splitKarnataka.camt).toBe(0.0);
      expect(splitKarnataka.samt).toBe(0.0);

      // Delhi POS 07 vs Client 27
      const splitDelhi = computeTaxSplit({
        txval: 50000,
        rt: 5,
        pos: '07',
        supplierGstin: clientGstinMaharashtra,
      });
      expect(splitDelhi.isIntraState).toBe(false);
      expect(splitDelhi.iamt).toBe(2500.0);
      expect(splitDelhi.camt).toBe(0.0);
      expect(splitDelhi.samt).toBe(0.0);
    });

    it('normalizes place of supply from state names or numeric codes', () => {
      expect(normalizePlaceOfSupply('27')?.code).toBe('27');
      expect(normalizePlaceOfSupply('Maharashtra')?.code).toBe('27');
      expect(normalizePlaceOfSupply('24')?.code).toBe('24');
      expect(normalizePlaceOfSupply('Gujarat')?.code).toBe('24');
      expect(normalizePlaceOfSupply('Karnataka')?.code).toBe('29');
      expect(normalizePlaceOfSupply('InvalidState')).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Rejection of Invalid GSTIN Checksums
  // ---------------------------------------------------------------------------
  describe('2. Rejection of Invalid GSTIN Checksums (Luhn Modulo-36)', () => {
    it('accepts valid synthetic GSTINs with authentic Luhn mod-36 checksums', () => {
      // Valid synthetic GSTINs with verified Luhn mod-36 checksums
      expect(validateGstinChecksum('27AAPFU0939F1ZV')).toBe(true);
      expect(validateGstinChecksum('24AAACH6789K1Z4')).toBe(true);
      expect(validateGstinChecksum('24FHOWV6792H1Z0')).toBe(true);
    });

    it('rejects GSTIN when 15th checksum character is corrupted', () => {
      // Mutate checksum character
      expect(validateGstinChecksum('27AAPFU0939F1ZX')).toBe(false); // expected V, got X
      expect(validateGstinChecksum('24AAACH6789K1Z9')).toBe(false); // expected 4, got 9
      expect(validateGstinChecksum('24FHOWV6792H1Z9')).toBe(false); // expected 0, got 9
    });

    it('rejects malformed GSTINs (invalid lengths, illegal characters, unknown state codes)', () => {
      expect(validateGstinChecksum('27AAPFU0939F1')).toBe(false); // only 13 chars
      expect(validateGstinChecksum('27AAPFU0939F1ZVV')).toBe(false); // 16 chars
      expect(validateGstinChecksum('XXAAPFU0939F1ZV')).toBe(false); // non-numeric state code
      expect(validateGstinChecksum('')).toBe(false);
    });

    it('quarantines CSV rows with invalid GSTIN checksum and reports actionable row error', () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-VALID,2026-04-10,27AAPFU0939F1ZV,Valid Buyer,27,10000,18,11800
INV-CORRUPT,2026-04-10,27AAPFU0939F1ZX,Corrupt Buyer,27,20000,18,23600`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin: clientGstinMaharashtra });

      expect(result.validRows).toHaveLength(1);
      expect(result.validRows[0].invoiceNo).toBe('INV-VALID');

      expect(result.invalidRows).toHaveLength(1);
      const invalidRow = result.invalidRows[0];
      expect(invalidRow.invoiceNo).toBe('INV-CORRUPT');
      expect(invalidRow.isValid).toBe(false);
      expect(invalidRow.errors.some((e) => e.toLowerCase().includes('checksum'))).toBe(true);

      expect(result.errors.some((e) => e.message.toLowerCase().includes('checksum'))).toBe(true);
      expect(result.summary.validRowsCount).toBe(1);
      expect(result.summary.invalidRowsCount).toBe(1);
    });

    it('permits B2C cash sales without buyer GSTIN as valid retail transactions', () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
CASH-001,2026-04-10,,,27,5000,18,5900`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin: clientGstinMaharashtra });

      expect(result.validRows).toHaveLength(1);
      expect(result.validRows[0].invoiceNo).toBe('CASH-001');
      expect(result.validRows[0].buyerGstin).toBeNull();
      expect(result.validRows[0].isValid).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Rejection of Unrecognized GST Rates
  // ---------------------------------------------------------------------------
  describe('3. Rejection of Unrecognized GST Rates against Rules Table', () => {
    it('accepts recognized statutory GST rates from rules table (0%, 0.25%, 3%, 5%, 12%, 18%, 28%, 40%)', () => {
      const activeRates = getStatutoryGstRates();
      expect(activeRates).toContain(0);
      expect(activeRates).toContain(5);
      expect(activeRates).toContain(12);
      expect(activeRates).toContain(18);
      expect(activeRates).toContain(28);

      expect(isStatutoryGstRate(18)).toBe(true);
      expect(isStatutoryGstRate(12)).toBe(true);
      expect(isStatutoryGstRate(5)).toBe(true);
      expect(isStatutoryGstRate(0)).toBe(true);
      expect(isStatutoryGstRate(0.25)).toBe(true);

      expect(isValidGstRate(18)).toBe(true);
      expect(isValidGstRate(28)).toBe(true);
    });

    it('rejects arbitrary, non-statutory GST rates (e.g. 17%, 15%, 25%, -5%)', () => {
      expect(isStatutoryGstRate(17)).toBe(false);
      expect(isStatutoryGstRate(15)).toBe(false);
      expect(isStatutoryGstRate(25)).toBe(false);
      expect(isStatutoryGstRate(19)).toBe(false);
      expect(isStatutoryGstRate(-5)).toBe(false);

      expect(isValidGstRate(17)).toBe(false);
      expect(isValidGstRate(15)).toBe(false);
    });

    it('quarantines CSV row containing 17% GST rate with clear error message', () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-OK,2026-04-10,27AAPFU0939F1ZV,Valid Buyer,27,10000,18,11800
INV-BAD-RATE,2026-04-10,27AAPFU0939F1ZV,Bad Rate Buyer,27,10000,17,11700`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin: clientGstinMaharashtra });

      expect(result.validRows).toHaveLength(1);
      expect(result.validRows[0].invoiceNo).toBe('INV-OK');

      expect(result.invalidRows).toHaveLength(1);
      const badRateRow = result.invalidRows[0];
      expect(badRateRow.invoiceNo).toBe('INV-BAD-RATE');
      expect(badRateRow.isValid).toBe(false);
      expect(badRateRow.errors.some((e) => e.includes('17%') || e.toLowerCase().includes('non-statutory'))).toBe(true);
    });

    it('computeTaxSplit throws clear error citing permitted statutory rates when called with 17%', () => {
      expect(() => {
        computeTaxSplit({
          txval: 10000,
          rt: 17, // Invalid rate!
          pos: '27',
          supplierGstin: clientGstinMaharashtra,
        });
      }).toThrow(/Statutory GST rate 17% is invalid/);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Credit Note Sign Handling and Validation
  // ---------------------------------------------------------------------------
  describe('4. Credit Note Sign Handling & Validation', () => {
    it('detects credit notes from doc_type column or negative invoice values', () => {
      expect(parseDocType('credit_note')).toBe('credit_note');
      expect(parseDocType('CN')).toBe('credit_note');
      expect(parseDocType('Credit Note')).toBe('credit_note');
      expect(parseDocType('CR')).toBe('credit_note');
      expect(parseDocType('tax_invoice', true)).toBe('credit_note'); // negative value triggers credit note
      expect(parseDocType('tax_invoice', false)).toBe('tax_invoice');
    });

    it('correctly aggregates credit notes in Sales CSV intake summary', () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total,Doc Type
INV-101,2026-04-10,27AAPFU0939F1ZV,Alpha Corp,27,100000,18,118000,tax_invoice
CN-201,2026-04-15,27AAPFU0939F1ZV,Alpha Corp,27,-20000,18,-23600,credit_note`;

      const result = parseAndValidateSalesCsv(csv, { clientGstin: clientGstinMaharashtra });

      expect(result.validRows).toHaveLength(2);
      expect(result.summary.creditNotesCount).toBe(1);
      expect(result.summary.creditNotesTaxable).toBe(20000);
      expect(result.summary.creditNotesTax).toBe(3600);
      expect(result.summary.creditNotesAmount).toBe(23600);

      // Invoices total and credit notes tracked distinctly
      expect(result.summary.totalTaxable).toBe(100000);
      expect(result.summary.totalTax).toBe(18000);
      expect(result.summary.totalAmount).toBe(118000);
    });

    it('formats credit notes with negative numbers in IMS Action Sheet CSV', () => {
      const records: ImsSheetRecordInput[] = [
        {
          supplier_gstin: '24AAACH6789K1Z4',
          supplier_name: 'Western Paper Mills',
          invoice_no: 'CN-0044',
          invoice_date: '2026-04-12',
          doc_type: 'credit_note',
          is_credit_note: true,
          taxable_value: -8000,
          igst: -1440,
          cgst: 0,
          sgst: 0,
          total: -9440,
          user_decision: 'pending',
        },
      ];

      const result = generateImsActionSheet(records, { clientGstin: clientGstinMaharashtra, periodFp: '042026' });

      expect(result.rowCount).toBe(1);
      expect(result.csv).toContain('CREDIT_NOTE');
      expect(result.csv).toContain('-8000.00');
      expect(result.csv).toContain('-1440.00');
      expect(result.csv).toContain('-9440.00');
    });

    it('maps credit notes into GSTR-1 Table 9B (cdnr) structure with ntty: C', () => {
      const gstr1Input: Gstr1ExportInput = {
        gstin: clientGstinMaharashtra,
        fp: '042026',
        creditNotes: [
          {
            nt_num: 'CN-2026-001',
            nt_dt: '18-04-2026',
            pos: '27',
            buyer_gstin: '27AAPFU0939F1ZV',
            ntty: 'C',
            taxable_value: 25000,
            tax_rate: 18,
            cgst: 2250,
            sgst: 2250,
            igst: 0,
          },
        ],
      };

      const result = generateGstr1Json(gstr1Input);
      expect(result.summary.cdnrNoteCount).toBe(1);
      const parsed = JSON.parse(result.json);

      expect(parsed.cdnr).toHaveLength(1);
      expect(parsed.cdnr[0].ctin).toBe('27AAPFU0939F1ZV');
      expect(parsed.cdnr[0].nt).toHaveLength(1);
      const note = parsed.cdnr[0].nt[0];
      expect(note.nt_num).toBe('CN-2026-001');
      expect(note.ntty).toBe('C');
      expect(note.val).toBe(29500);
      expect(note.itms[0].itm_det.txval).toBe(25000);
      expect(note.itms[0].itm_det.camt).toBe(2250);
      expect(note.itms[0].itm_det.samt).toBe(2250);
    });
  });
});
