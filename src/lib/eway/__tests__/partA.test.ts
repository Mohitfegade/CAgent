import { describe, it, expect } from 'vitest';
import { generateFakeGstin } from '@/lib/gst/gstin';
import type { SalesInvoiceListItem } from '@/lib/sales/queries';
import {
  mapSalesInvoiceToPartA,
  validatePartA,
  type SalesInvoiceDbRowLike,
} from '../partA';

function makeInvoiceListItem(
  overrides: Partial<SalesInvoiceListItem> = {}
): SalesInvoiceListItem {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    firmId: '00000000-0000-4000-8000-000000000002',
    clientId: '00000000-0000-4000-8000-000000000003',
    invoiceNo: 'INV/2026/001',
    invoiceDate: '2026-11-15',
    buyerGstin: generateFakeGstin('27'),
    buyerName: 'Alpha Traders',
    placeOfSupply: '27',
    placeOfSupplyName: 'Maharashtra',
    taxableValue: 60000,
    cgst: 5400,
    sgst: 5400,
    igst: 0,
    cess: 0,
    total: 70800,
    docType: 'tax_invoice',
    status: 'finalized',
    createdAt: '2026-11-15T10:00:00Z',
    ...overrides,
  };
}

describe('partA: mapSalesInvoiceToPartA & validatePartA', () => {
  it('maps SalesInvoiceListItem intra-state invoice to valid Part A in integer paise', () => {
    const supplierGstin = generateFakeGstin('27');
    const buyerGstin = generateFakeGstin('27');
    const invoice = makeInvoiceListItem({ buyerGstin });

    const partA = mapSalesInvoiceToPartA({
      invoice,
      supplier: {
        gstin: supplierGstin,
        tradeName: 'Supplier Corp',
        addr1: 'Plot 10, MIDC',
        place: 'Pune',
        pincode: 411001,
      },
      recipient: {
        addr1: 'Shop 5, Market Road',
        place: 'Mumbai',
        pincode: 400001,
      },
      defaultHsnCode: '8471',
    });

    expect(partA.totalValuePaise).toBe(6000000);
    expect(partA.cgstValuePaise).toBe(540000);
    expect(partA.sgstValuePaise).toBe(540000);
    expect(partA.igstValuePaise).toBe(0);
    expect(partA.totInvValuePaise).toBe(7080000);
    expect(partA.itemList[0].taxableAmountPaise).toBe(6000000);
    expect(partA.fromStateCode).toBe(27);
    expect(partA.toStateCode).toBe(27);

    const validation = validatePartA(partA);
    expect(validation.valid).toBe(true);
    expect(validation.flags).toHaveLength(0);
  });

  it('maps DB sales_invoices row and handles unregistered recipient (URP)', () => {
    const supplierGstin = generateFakeGstin('29');
    const dbRow: SalesInvoiceDbRowLike = {
      invoice_no: 'INV-DB-101',
      invoice_date: '2026-11-10',
      buyer_gstin: null,
      buyer_name: 'Walk-in Buyer',
      place_of_supply: '29',
      taxable_value: 55000.5,
      cgst: 4950.05,
      sgst: 4950.05,
      igst: 0,
      cess: 0,
      total: 64900.6,
      doc_type: 'INV',
    };

    const partA = mapSalesInvoiceToPartA({
      invoice: dbRow,
      supplier: {
        gstin: supplierGstin,
        tradeName: 'Karnataka Supplier',
        addr1: 'MG Road',
        place: 'Bengaluru',
        pincode: 560001,
      },
      recipient: {
        addr1: 'Jayanagar',
        place: 'Bengaluru',
        pincode: 560011,
      },
      defaultHsnCode: '7308',
    });

    expect(partA.toGstin).toBe('URP');
    expect(partA.totalValuePaise).toBe(5500050);
    expect(partA.totInvValuePaise).toBe(6490060);
    expect(validatePartA(partA).valid).toBe(true);
  });

  it('handles Bill-To Ship-To (transType = 2): toGstin/toStateCode from Bill-To, address/actualToStateCode from Ship-To', () => {
    const supplierGstin = generateFakeGstin('27');
    const billToGstin = generateFakeGstin('29'); // Karnataka Bill-To
    const invoice = makeInvoiceListItem({
      buyerGstin: billToGstin,
      placeOfSupply: '29',
      cgst: 0,
      sgst: 0,
      igst: 10800,
      total: 70800,
    });

    const partA = mapSalesInvoiceToPartA({
      invoice,
      supplier: {
        gstin: supplierGstin,
        tradeName: 'MH Supplier',
        addr1: 'Andheri',
        place: 'Mumbai',
        pincode: 400053,
      },
      recipient: {
        tradeName: 'KA Bill-To Corp',
      },
      shipTo: {
        addr1: 'Warehouse 9, Industrial Estate',
        place: 'Chennai',
        pincode: 600001,
        stateCode: 33, // Tamil Nadu Ship-To
      },
      defaultHsnCode: '847130',
    });

    expect(partA.transType).toBe(2);
    expect(partA.toGstin).toBe(billToGstin);
    expect(partA.toTrdName).toBe('KA Bill-To Corp');
    expect(partA.toStateCode).toBe(29); // Bill-To state
    expect(partA.actualToStateCode).toBe(33); // Ship-To state
    expect(partA.toAddr1).toBe('Warehouse 9, Industrial Estate');
    expect(partA.toPlace).toBe('Chennai');
    expect(partA.toPincode).toBe(600001);

    expect(validatePartA(partA).valid).toBe(true);
  });

  it('blocks intra-state supply with non-zero IGST and inter-state supply with non-zero CGST/SGST', () => {
    const supplierGstin = generateFakeGstin('27');
    const buyerIntra = generateFakeGstin('27');
    const intraWithIgst = mapSalesInvoiceToPartA({
      invoice: makeInvoiceListItem({
        buyerGstin: buyerIntra,
        cgst: 0,
        sgst: 0,
        igst: 10800,
      }),
      supplier: {
        gstin: supplierGstin,
        addr1: 'Addr',
        place: 'Pune',
        pincode: 411001,
      },
      recipient: { addr1: 'Addr', place: 'Mumbai', pincode: 400001 },
      defaultHsnCode: '8471',
    });

    const intraRes = validatePartA(intraWithIgst);
    expect(intraRes.valid).toBe(false);
    expect(intraRes.flags.some((f) => f.code === 'INTRA_STATE_IGST_NON_ZERO')).toBe(true);

    const buyerInter = generateFakeGstin('29');
    const interWithCgst = mapSalesInvoiceToPartA({
      invoice: makeInvoiceListItem({
        buyerGstin: buyerInter,
        placeOfSupply: '29',
        cgst: 5400,
        sgst: 5400,
        igst: 0,
      }),
      supplier: {
        gstin: supplierGstin,
        addr1: 'Addr',
        place: 'Pune',
        pincode: 411001,
      },
      recipient: { addr1: 'Addr', place: 'Bengaluru', pincode: 560001 },
      defaultHsnCode: '8471',
    });

    const interRes = validatePartA(interWithCgst);
    expect(interRes.valid).toBe(false);
    expect(interRes.flags.some((f) => f.code === 'INTER_STATE_CGST_SGST_NON_ZERO')).toBe(true);
  });

  it('blocks invalid HSN, docNo > 16 chars, invalid docDate, and expired document age', () => {
    const supplierGstin = generateFakeGstin('27');
    const buyerGstin = generateFakeGstin('27');
    const partA = mapSalesInvoiceToPartA({
      invoice: makeInvoiceListItem({
        buyerGstin,
        invoiceNo: 'VERY-LONG-INVOICE-NUMBER-12345',
        invoiceDate: '2025-01-01',
      }),
      supplier: {
        gstin: supplierGstin,
        addr1: 'Addr',
        place: 'Pune',
        pincode: 411001,
      },
      recipient: { addr1: 'Addr', place: 'Mumbai', pincode: 400001 },
      defaultHsnCode: '12', // invalid: < 4 digits
    });

    const res = validatePartA(partA, { referenceDate: '2026-11-15' });
    expect(res.valid).toBe(false);
    const codes = res.flags.map((f) => f.code);
    expect(codes).toContain('INVALID_DOC_NO');
    expect(codes).toContain('INVALID_MAIN_HSN');
    expect(codes).toContain('INVALID_ITEM_HSN');
    expect(codes).toContain('DOC_AGE_EXCEEDED');
  });
});
