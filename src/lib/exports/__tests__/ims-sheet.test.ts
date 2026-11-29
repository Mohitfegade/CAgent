import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import {
  generateImsActionSheet,
  IMS_ACTION_SHEET_HEADERS,
  escapeCsvCell,
  sanitizeStatutoryText,
  formatInvoiceDate,
  type ImsSheetRecordInput,
  type ImsSheetOptions,
} from '../ims-sheet';
import { parseDelimitedText } from '@/lib/gstr2b/parse-csv';

const defaultOptions: ImsSheetOptions = {
  clientGstin: '27AABCU9603R1ZM',
  periodFp: '042026',
};

function createSampleRecord(overrides: Partial<ImsSheetRecordInput> = {}): ImsSheetRecordInput {
  return {
    supplier_gstin: '27AAPFU0939F1ZV',
    supplier_name: 'Shree Ganesh Traders (Demo)',
    invoice_no: 'INV-2026-001',
    invoice_date: '2026-04-10',
    doc_type: 'INVOICE',
    taxable_value: 10000,
    cgst: 900,
    sgst: 900,
    igst: 0,
    cess: 0,
    total_tax: 1800,
    total_amount: 11800,
    user_decision: 'accepted',
    ...overrides,
  };
}

describe('IMS Action Sheet CSV Generator', () => {
  describe('CSV Header Structure', () => {
    it('generates the exact RFC 4180 header row with 15 required columns', () => {
      const records = [createSampleRecord()];
      const result = generateImsActionSheet(records, defaultOptions);

      const parsed = parseDelimitedText(result.csv);
      expect(parsed.length).toBe(2); // Header + 1 record

      const headers = parsed[0];
      expect(headers).toEqual([...IMS_ACTION_SHEET_HEADERS]);
      expect(headers.length).toBe(15);
      expect(headers).toEqual([
        'Supplier GSTIN',
        'Supplier Legal / Trade Name',
        'Invoice Number',
        'Invoice Date',
        'Document Type',
        'Taxable Value',
        'IGST',
        'CGST',
        'SGST',
        'Cess',
        'Total Tax',
        'Total Amount',
        'IMS Decision',
        'Statutory Rationale / Remark',
        'Statutory Citation',
      ]);
    });
  });

  describe('Escaping of Special Characters, Quotes, and Commas', () => {
    it('correctly escapes commas, quotes, and newlines in CSV cells', () => {
      expect(escapeCsvCell('SimpleText')).toBe('SimpleText');
      expect(escapeCsvCell('Acme, Traders')).toBe('"Acme, Traders"');
      expect(escapeCsvCell('M/S "Super" Goods')).toBe('"M/S ""Super"" Goods"');
      expect(escapeCsvCell('Line1\nLine2')).toBe('"Line1\nLine2"');
      expect(escapeCsvCell('Line1\r\nLine2, with "quotes"')).toBe('"Line1\r\nLine2, with ""quotes"""');
      expect(escapeCsvCell(null)).toBe('');
      expect(escapeCsvCell(undefined)).toBe('');
      expect(escapeCsvCell(1234.56)).toBe('1234.56');
    });

    it('roundtrips special characters cleanly through CSV parser', () => {
      const complexRecord = createSampleRecord({
        supplier_name: 'Shree Ganesh, "Provisions" & Spices Ltd.',
        invoice_no: 'INV/"2026",#99',
        rationale: 'Mismatch found in tax values, requiring verification.\nNeeds invoice copy.',
        citation: 'Section 170 & Circular 64/38/2018-GST, Para 5',
      });

      const result = generateImsActionSheet([complexRecord], defaultOptions);
      const rows = parseDelimitedText(result.csv);

      expect(rows.length).toBe(2);
      const dataRow = rows[1];
      expect(dataRow[1]).toBe('Shree Ganesh, "Provisions" & Spices Ltd.');
      expect(dataRow[2]).toBe('INV/"2026",#99');
      expect(dataRow[13]).toBe(
        'Mismatch found in tax values, requiring verification.\nNeeds invoice copy.'
      );
      expect(dataRow[14]).toBe('Section 170 & Circular 64/38/2018-GST, Para 5');
    });

    it('neutralizes spreadsheet formula injection (CWE-1236) by prefixing dangerous characters with single quote', () => {
      const injectionRecord = createSampleRecord({
        supplier_name: '=cmd|"/C calc"!A0',
        invoice_no: '@SUM(A1:A10)',
        rationale: '+12345-exfiltrate',
      });

      const result = generateImsActionSheet([injectionRecord], defaultOptions);
      const rows = parseDelimitedText(result.csv);

      expect(rows.length).toBe(2);
      const dataRow = rows[1];
      expect(dataRow[1]).toBe('\'=cmd|"/C calc"!A0');
      expect(dataRow[2]).toBe('\'@SUM(A1:A10)');
      expect(dataRow[13]).toBe('\'+12345-exfiltrate');
    });
  });

  describe('Decision Gate & Exclusion of Unapproved Records', () => {
    it('only includes records where human accountant has made a decision', () => {
      const records: ImsSheetRecordInput[] = [
        createSampleRecord({ invoice_no: 'INV-ACCEPTED', user_decision: 'accepted' }),
        createSampleRecord({ invoice_no: 'INV-REJECTED', user_decision: 'rejected' }),
        createSampleRecord({ invoice_no: 'INV-PENDING', user_decision: 'pending' }),
        createSampleRecord({ invoice_no: 'INV-UNDECIDED-1', user_decision: null }),
        createSampleRecord({ invoice_no: 'INV-UNDECIDED-2', user_decision: undefined }),
        createSampleRecord({ invoice_no: 'INV-UNDECIDED-3', user_decision: 'none' }),
        createSampleRecord({ invoice_no: 'INV-UNDECIDED-4', user_decision: '' }),
      ];

      const result = generateImsActionSheet(records, defaultOptions);

      expect(result.rowCount).toBe(3);
      expect(result.summary.accepted).toBe(1);
      expect(result.summary.rejected).toBe(1);
      expect(result.summary.pending).toBe(1);

      const parsed = parseDelimitedText(result.csv);
      expect(parsed.length).toBe(4); // 1 header + 3 data rows

      const invoiceNos = parsed.slice(1).map((row) => row[2]);
      expect(invoiceNos).toEqual(['INV-ACCEPTED', 'INV-REJECTED', 'INV-PENDING']);
    });

    it('accepts uppercase and variant decision casing', () => {
      const records: ImsSheetRecordInput[] = [
        createSampleRecord({ invoice_no: 'INV-1', user_decision: 'ACCEPT' }),
        createSampleRecord({ invoice_no: 'INV-2', user_decision: 'REJECT' }),
        createSampleRecord({ invoice_no: 'INV-3', user_decision: 'PENDING' }),
      ];

      const result = generateImsActionSheet(records, defaultOptions);
      expect(result.rowCount).toBe(3);

      const parsed = parseDelimitedText(result.csv);
      expect(parsed[1][12]).toBe('ACCEPT');
      expect(parsed[2][12]).toBe('REJECT');
      expect(parsed[3][12]).toBe('PENDING');
    });
  });

  describe('Error Handling for Zero Approved Decisions', () => {
    it('throws Error("No approved decisions found for export") when record list is empty', () => {
      expect(() => generateImsActionSheet([], defaultOptions)).toThrow(
        'No approved decisions found for export'
      );
    });

    it('throws Error("No approved decisions found for export") when all records are unapproved', () => {
      const records: ImsSheetRecordInput[] = [
        createSampleRecord({ user_decision: null }),
        createSampleRecord({ user_decision: undefined }),
        createSampleRecord({ user_decision: 'none' }),
      ];

      expect(() => generateImsActionSheet(records, defaultOptions)).toThrow(
        'No approved decisions found for export'
      );
    });

    it('validates options presence and structure', () => {
      const records = [createSampleRecord()];
      // @ts-expect-error testing runtime check
      expect(() => generateImsActionSheet(records, null)).toThrow('Options object');
      // @ts-expect-error testing runtime check
      expect(() => generateImsActionSheet(records, { clientGstin: '' })).toThrow('clientGstin');
      // @ts-expect-error testing runtime check
      expect(() => generateImsActionSheet(records, { clientGstin: '27AABCU9603R1ZM' })).toThrow(
        'periodFp'
      );
    });
  });

  describe('Credit Note Sign Representation', () => {
    it('correctly represents credit note amounts with negative signs', () => {
      const records: ImsSheetRecordInput[] = [
        createSampleRecord({
          invoice_no: 'INV-REGULAR',
          doc_type: 'INVOICE',
          is_credit_note: false,
          taxable_value: 50000,
          igst: 9000,
          cgst: 0,
          sgst: 0,
          cess: 0,
          total_tax: 9000,
          total_amount: 59000,
          user_decision: 'accepted',
        }),
        createSampleRecord({
          invoice_no: 'CN-2026-001',
          doc_type: 'CREDIT_NOTE',
          is_credit_note: true,
          taxable_value: 10000,
          igst: 1800,
          cgst: 0,
          sgst: 0,
          cess: 0,
          total_tax: 1800,
          total_amount: 11800,
          user_decision: 'accepted',
        }),
      ];

      const result = generateImsActionSheet(records, defaultOptions);
      expect(result.rowCount).toBe(2);

      const parsed = parseDelimitedText(result.csv);
      const regularRow = parsed[1];
      const creditNoteRow = parsed[2];

      // Regular Invoice
      expect(regularRow[4]).toBe('INVOICE');
      expect(regularRow[5]).toBe('50000.00'); // Taxable
      expect(regularRow[6]).toBe('9000.00'); // IGST
      expect(regularRow[7]).toBe('0.00'); // CGST
      expect(regularRow[8]).toBe('0.00'); // SGST
      expect(regularRow[9]).toBe('0.00'); // Cess
      expect(regularRow[10]).toBe('9000.00'); // Total Tax
      expect(regularRow[11]).toBe('59000.00'); // Total Amount

      // Credit Note (All amounts negative, zero columns formatted as 0.00)
      expect(creditNoteRow[4]).toBe('CREDIT_NOTE');
      expect(creditNoteRow[5]).toBe('-10000.00');
      expect(creditNoteRow[6]).toBe('-1800.00');
      expect(creditNoteRow[7]).toBe('0.00'); // not -0.00
      expect(creditNoteRow[8]).toBe('0.00');
      expect(creditNoteRow[9]).toBe('0.00');
      expect(creditNoteRow[10]).toBe('-1800.00');
      expect(creditNoteRow[11]).toBe('-11800.00');

      // Net tax summary using exact paise math: 9000 - 1800 = 7200
      expect(result.summary.totalTax).toBe(7200);
    });

    it('handles negative inputs on credit notes without double-negation', () => {
      const creditNoteWithNegativeInput = createSampleRecord({
        invoice_no: 'CN-NEG',
        is_credit_note: true,
        taxable_value: -5000,
        cgst: -450,
        sgst: -450,
        igst: 0,
        cess: 0,
        total_tax: -900,
        total_amount: -5900,
        user_decision: 'accepted',
      });

      const result = generateImsActionSheet([creditNoteWithNegativeInput], defaultOptions);
      const parsed = parseDelimitedText(result.csv);
      const row = parsed[1];

      expect(row[4]).toBe('CREDIT_NOTE');
      expect(row[5]).toBe('-5000.00');
      expect(row[7]).toBe('-450.00');
      expect(row[8]).toBe('-450.00');
      expect(row[10]).toBe('-900.00');
      expect(row[11]).toBe('-5900.00');
      expect(result.summary.totalTax).toBe(-900);
    });
  });

  describe('Statutory Citations & Phrasing Guardrails', () => {
    it('applies statutory defaults based on decision and document type', () => {
      const records: ImsSheetRecordInput[] = [
        createSampleRecord({
          invoice_no: 'INV-ACCEPT',
          user_decision: 'accepted',
        }),
        createSampleRecord({
          invoice_no: 'INV-REJECT',
          user_decision: 'rejected',
        }),
        createSampleRecord({
          invoice_no: 'INV-PENDING',
          user_decision: 'pending',
          is_credit_note: false,
        }),
        createSampleRecord({
          invoice_no: 'CN-PENDING',
          user_decision: 'pending',
          is_credit_note: true,
        }),
      ];

      const result = generateImsActionSheet(records, defaultOptions);
      const parsed = parseDelimitedText(result.csv);

      // ACCEPT
      expect(parsed[1][14]).toBe('Section 16(2)(aa) CGST Act, 2017');
      expect(parsed[1][13]).toContain('Section 16(2)');

      // REJECT
      expect(parsed[2][14]).toBe('Section 16(2) CGST Act & Section 50; Interest under Section 50');
      expect(parsed[2][13]).toContain('duplicate');

      // PENDING - Normal Invoice
      expect(parsed[3][14]).toBe('Section 16(2)(b) CGST Act, 2017 & IMS Guidelines');
      expect(parsed[3][13]).toContain('14th');

      // PENDING - Credit Note
      expect(parsed[4][14]).toBe('GSTN IMS Advisory & CGST Rule 60(7)');
      expect(parsed[4][13]).toContain('Credit note requires verification');
    });

    it('NEVER contains prohibited phrasing in CSV output', () => {
      const recordsWithProhibitedText: ImsSheetRecordInput[] = [
        createSampleRecord({
          invoice_no: 'INV-PROHIBITED-1',
          rationale: 'IMS is mandatory since April 2026 according to latest advisory.',
          citation: 'Section 50 (18% interest)',
          user_decision: 'accepted',
        }),
        createSampleRecord({
          invoice_no: 'INV-PROHIBITED-2',
          rationale: 'Subject to 24% interest under GST for late payment.',
          citation: 'Section 50 with 18% interest per annum',
          user_decision: 'rejected',
        }),
      ];

      const result = generateImsActionSheet(recordsWithProhibitedText, defaultOptions);

      // Invariant 1: NEVER mention 18% or 24% for interest
      expect(result.csv).not.toMatch(/18%\s+interest/i);
      expect(result.csv).not.toMatch(/24%\s+interest/i);
      expect(result.csv).not.toMatch(/interest\s+(?:at|of)\s+(?:18%|24%)/i);

      // Invariant 2: NEVER mention "IMS is mandatory since April 2026"
      expect(result.csv).not.toMatch(/IMS is mandatory since April 2026/i);

      // Invariant 3: Enforces mandatory replacements
      expect(result.csv).toContain('Interest under Section 50');
      expect(result.csv).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
    });

    it('unit test sanitizeStatutoryText handles various edge cases', () => {
      expect(sanitizeStatutoryText('')).toBe('');
      expect(
        sanitizeStatutoryText('Rule applies because IMS is mandatory since April 2026.')
      ).toBe(
        'Rule applies because Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th..'
      );
      expect(sanitizeStatutoryText('Liable for 18% interest under GST.')).toBe(
        'Liable for Interest under Section 50.'
      );
      expect(sanitizeStatutoryText('Section 50 (24%)')).toBe(
        'Section 50; Interest under Section 50'
      );
      expect(sanitizeStatutoryText('Standard tax rate is 18% for services')).toBe(
        'Standard tax rate is 18% for services'
      );
    });
  });

  describe('Payload Hash Determinism & Cryptographic Verification', () => {
    it('produces identical payload hash for the exact same dataset across multiple invocations', () => {
      const records = [
        createSampleRecord({ invoice_no: 'INV-1', user_decision: 'accepted' }),
        createSampleRecord({ invoice_no: 'INV-2', user_decision: 'rejected' }),
      ];

      const run1 = generateImsActionSheet(records, defaultOptions);
      const run2 = generateImsActionSheet(records, defaultOptions);

      expect(run1.payloadHash).toBe(run2.payloadHash);
      expect(run1.csv).toBe(run2.csv);

      // Verify payloadHash is accurate SHA-256 of the CSV string
      const expectedHash = createHash('sha256').update(run1.csv, 'utf8').digest('hex');
      expect(run1.payloadHash).toBe(expectedHash);
    });

    it('produces different hash when data content changes', () => {
      const baseRecord = createSampleRecord({ invoice_no: 'INV-1', user_decision: 'accepted' });
      const modifiedRecord = createSampleRecord({
        invoice_no: 'INV-1',
        taxable_value: 10001,
        user_decision: 'accepted',
      });

      const res1 = generateImsActionSheet([baseRecord], defaultOptions);
      const res2 = generateImsActionSheet([modifiedRecord], defaultOptions);

      expect(res1.payloadHash).not.toBe(res2.payloadHash);
    });
  });

  describe('Date Formatting Utilities', () => {
    it('formats ISO, date strings, and Date objects to YYYY-MM-DD cleanly', () => {
      expect(formatInvoiceDate('2026-04-15')).toBe('2026-04-15');
      expect(formatInvoiceDate('2026-04-15T14:30:00.000Z')).toBe('2026-04-15');
      expect(formatInvoiceDate('15-04-2026')).toBe('2026-04-15');
      expect(formatInvoiceDate('15/04/2026')).toBe('2026-04-15');
      expect(formatInvoiceDate(new Date(Date.UTC(2026, 3, 15)))).toBe('2026-04-15');
      expect(formatInvoiceDate(null)).toBe('');
      expect(formatInvoiceDate(undefined)).toBe('');
    });
  });
});
