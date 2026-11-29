import { describe, it, expect } from 'vitest';
import {
  parseDelimitedText,
  detectColumnMapping,
  inspectGstr2bCsv,
  parseGstr2bCsv,
} from '../parse-csv';

describe('GSTR-2B CSV Parser: parseDelimitedText', () => {
  it('parses standard comma-delimited rows with quoted fields', () => {
    const csv = `GSTIN,Invoice No,"Supplier, Name",Taxable\n27AAPFU0939F1ZV,INV-01,"Apex, Traders",5000\n27SUPPL1111S1Z8,INV-02,Bharat,2000`;
    const rows = parseDelimitedText(csv);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual(['GSTIN', 'Invoice No', 'Supplier, Name', 'Taxable']);
    expect(rows[1][2]).toBe('Apex, Traders');
  });

  it('handles tab-delimited text', () => {
    const tsv = "GSTIN\tInvoice No\tTaxable\n27AAPFU0939F1ZV\tINV-01\t5000";
    const rows = parseDelimitedText(tsv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(['GSTIN', 'Invoice No', 'Taxable']);
    expect(rows[1]).toEqual(['27AAPFU0939F1ZV', 'INV-01', '5000']);
  });
});

describe('GSTR-2B CSV Parser: detectColumnMapping', () => {
  it('auto-detects standard portal and accounting headers', () => {
    const headers = ['Supplier GSTIN', 'Trade Name', 'Invoice Number', 'Invoice Date', 'Taxable Amount', 'CGST', 'SGST', 'IGST'];
    const mapping = detectColumnMapping(headers);

    expect(mapping.supplier_gstin).toBe('Supplier GSTIN');
    expect(mapping.supplier_name).toBe('Trade Name');
    expect(mapping.doc_no).toBe('Invoice Number');
    expect(mapping.doc_date).toBe('Invoice Date');
    expect(mapping.taxable_value).toBe('Taxable Amount');
    expect(mapping.cgst).toBe('CGST');
    expect(mapping.sgst).toBe('SGST');
  });
});

describe('GSTR-2B CSV Parser: parseGstr2bCsv', () => {
  const sampleCsv = `Supplier GSTIN,Supplier Name,Invoice No,Date,Type,Taxable,CGST,SGST,IGST,IMS Action
27SUPPL1111S1Z8,National Paper Mills,INV-101,15-04-2026,INV,10000,900,900,0,Accepted
27SUPPL1111S1Z8,National Paper Mills,CN-501,20-04-2026,Credit Note,2000,180,180,0,Pending`;

  it('parses CSV into normalized Gstr2b records with credit note sign inversion', () => {
    const res = parseGstr2bCsv(sampleCsv, undefined, {
      recipientGstin: '27AAPFU0939F1ZV',
      returnPeriodFp: '042026',
    });

    expect(res.recipientGstin).toBe('27AAPFU0939F1ZV');
    expect(res.returnPeriodFp).toBe('042026');
    expect(res.records).toHaveLength(2);

    // Record 1: Normal Invoice
    const inv = res.records[0];
    expect(inv.doc_no).toBe('INV-101');
    expect(inv.doc_no_norm).toBe('INV101');
    expect(inv.source_format).toBe('csv');
    expect(inv.is_credit_note).toBe(false);
    expect(inv.taxable_value).toBe(10000);
    expect(inv.cgst).toBe(900);
    expect(inv.ims_action).toBe('accepted');

    // Record 2: Credit Note
    const cn = res.records[1];
    expect(cn.doc_no).toBe('CN-501');
    expect(cn.doc_no_norm).toBe('CN501');
    expect(cn.source_format).toBe('csv');
    expect(cn.is_credit_note).toBe(true);
    expect(cn.taxable_value).toBe(-2000); // Inverted sign
    expect(cn.cgst).toBe(-180);
    expect(cn.ims_action).toBe('pending');

    // Summary net totals
    expect(res.summary.totalTaxable).toBe(8000); // 10000 - 2000
    expect(res.summary.totalCgst).toBe(720);     // 900 - 180
  });

  it('extracts recipientGstin from CSV without being masked by meta.recipientGstin', () => {
    const csvWithRecipient = `Recipient GSTIN,Supplier GSTIN,Invoice No,Invoice Date,Taxable Value,CGST,SGST
29FAKER9999B1Z5,27SUPPL1111S1Z8,INV-201,15-04-2026,5000,450,450`;

    const inspection = inspectGstr2bCsv(csvWithRecipient);
    expect(inspection.detectedMapping.recipient_gstin).toBe('Recipient GSTIN');
    expect(inspection.detectedMapping.supplier_gstin).toBe('Supplier GSTIN');

    const res = parseGstr2bCsv(csvWithRecipient, undefined, {
      recipientGstin: '27AAPFU0939F1ZV',
      returnPeriodFp: '042026',
    });

    expect(res.recipientGstin).toBe('29FAKER9999B1Z5');
    expect(res.records[0].recipient_gstin).toBe('29FAKER9999B1Z5');
    expect(res.records[0].source_format).toBe('csv');
  });

  it('supports user-confirmed custom column mapping overrides', () => {
    const customCsv = `Buyer Tax ID,Vendor Tax ID,Bill Ref,Bill Dt,Net Amt,Central GST,State GST
27AAPFU0939F1ZV,27SUPPL1111S1Z8,BILL/009,18-04-2026,12000,1080,1080`;

    const res = parseGstr2bCsv(customCsv, {
      recipient_gstin: 'Buyer Tax ID',
      supplier_gstin: 'Vendor Tax ID',
      doc_no: 'Bill Ref',
      doc_date: 'Bill Dt',
      taxable_value: 'Net Amt',
      cgst: 'Central GST',
      sgst: 'State GST',
    });

    expect(res.recipientGstin).toBe('27AAPFU0939F1ZV');
    expect(res.records).toHaveLength(1);
    expect(res.records[0].supplier_gstin).toBe('27SUPPL1111S1Z8');
    expect(res.records[0].doc_no_norm).toBe('BILL9');
    expect(res.records[0].taxable_value).toBe(12000);
    expect(res.records[0].cgst).toBe(1080);
    expect(res.records[0].source_format).toBe('csv');
  });

  it('inspects CSV headers and provides confidence rating', () => {
    const inspection = inspectGstr2bCsv(sampleCsv);
    expect(inspection.headers).toContain('Supplier GSTIN');
    expect(inspection.sampleRows).toHaveLength(2);
    expect(inspection.confidence).toBe(1); // 4/4 essential columns matched
  });
});
