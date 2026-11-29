import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { buildOutwardTables } from '../outward';
import {
  Gstr3bTable31Schema,
  Gstr3bTable32RowSchema,
} from '../types';
import type { SalesInvoiceListItem } from '@/lib/sales/queries';

describe('buildOutwardTables (Lane A)', () => {
  it('routes SalesInvoiceListItem records into 3.1(a), 3.1(c), handles CN/DN, and zeroes 3.1(d)', () => {
    const invoices: SalesInvoiceListItem[] = [
      {
        id: '1',
        firmId: 'f1',
        clientId: 'c1',
        invoiceNo: 'INV/001',
        invoiceDate: '2026-11-02',
        buyerGstin: '27AABCT3518Q1ZV',
        buyerName: 'Intra B2B Buyer',
        placeOfSupply: '27',
        placeOfSupplyName: 'Maharashtra',
        taxableValue: 10000.1,
        cgst: 900.01,
        sgst: 900.01,
        igst: 0,
        cess: 0,
        total: 11800.12,
        docType: 'tax_invoice',
        status: 'approved',
        createdAt: '2026-11-02T10:00:00Z',
      },
      {
        id: '2',
        firmId: 'f1',
        clientId: 'c1',
        invoiceNo: 'DN/001',
        invoiceDate: '2026-11-05',
        buyerGstin: '27AABCT3518Q1ZV',
        buyerName: 'Intra B2B Buyer',
        placeOfSupply: '27',
        placeOfSupplyName: 'Maharashtra',
        taxableValue: 500.2,
        cgst: 45.02,
        sgst: 45.02,
        igst: 0,
        cess: 0,
        total: 590.24,
        docType: 'debit_note',
        status: 'approved',
        createdAt: '2026-11-05T10:00:00Z',
      },
      {
        id: '3',
        firmId: 'f1',
        clientId: 'c1',
        invoiceNo: 'CN/001',
        invoiceDate: '2026-11-08',
        buyerGstin: '27AABCT3518Q1ZV',
        buyerName: 'Intra B2B Buyer',
        placeOfSupply: '27',
        placeOfSupplyName: 'Maharashtra',
        taxableValue: 200.05,
        cgst: 18.0,
        sgst: 18.0,
        igst: 0,
        cess: 0,
        total: 236.05,
        docType: 'credit_note',
        status: 'approved',
        createdAt: '2026-11-08T10:00:00Z',
      },
      {
        id: '4',
        firmId: 'f1',
        clientId: 'c1',
        invoiceNo: 'BOS/001',
        invoiceDate: '2026-11-09',
        buyerGstin: null,
        buyerName: 'Exempt Retail',
        placeOfSupply: '24',
        placeOfSupplyName: 'Gujarat',
        taxableValue: 3000,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        total: 3000,
        docType: 'bill_of_supply',
        status: 'approved',
        createdAt: '2026-11-09T10:00:00Z',
      },
    ];

    const result = buildOutwardTables(invoices, '27');

    // Schema validation
    expect(() => Gstr3bTable31Schema.parse(result.table31)).not.toThrow();
    expect(() => z.array(Gstr3bTable32RowSchema).parse(result.table32)).not.toThrow();

    // 3.1(a): 10000.10 + 500.20 - 200.05 = 10300.25 => 1030025 paise (exact, no float drift)
    expect(result.table31.outwardTaxable31a).toEqual({
      taxableValuePaise: 1030025,
      cgstPaise: 92703, // 90001 + 4502 - 1800
      sgstPaise: 92703,
      igstPaise: 0,
      cessPaise: 0,
    });

    // 3.1(c): Bill of supply with 0 tax
    expect(result.table31.nilExempt31c).toEqual({
      taxableValuePaise: 300000,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      cessPaise: 0,
    });

    // 3.1(d): Always zeroed by outward builder (owned by Lane C rcm.ts)
    expect(result.table31.inwardRcm31d).toEqual({
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      cessPaise: 0,
    });

    // BOS (nil/exempt) should NOT appear in Table 3.2 even though inter-state & unregistered
    expect(result.table32).toEqual([]);
  });

  it('classifies zero-rated (3.1b), nil/exempt (3.1c), and non-GST (3.1e) via supplyCategory', () => {
    const result = buildOutwardTables(
      [
        {
          docType: 'tax_invoice',
          supplyCategory: 'zero_rated',
          placeOfSupply: '96',
          taxableValuePaise: 5000000,
          igstPaise: 900000,
        },
        {
          docType: 'tax_invoice',
          supplyCategory: 'nil_exempt',
          placeOfSupply: '27',
          taxableValuePaise: 120000,
        },
        {
          docType: 'tax_invoice',
          supplyCategory: 'non_gst',
          placeOfSupply: '27',
          taxableValuePaise: 85000,
        },
      ],
      '27'
    );

    expect(result.table31.zeroRated31b).toEqual({
      taxableValuePaise: 5000000,
      igstPaise: 900000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 0,
    });
    expect(result.table31.nilExempt31c.taxableValuePaise).toBe(120000);
    expect(result.table31.nonGst31e.taxableValuePaise).toBe(85000);
    expect(result.table32).toEqual([]);
  });

  it('populates Table 3.2 grouped by placeOfSupply for inter-state unregistered, composition, and UIN buyers', () => {
    const result = buildOutwardTables(
      [
        // Inter-state unregistered (!buyerGstin) -> Delhi (07)
        {
          docType: 'tax_invoice',
          buyerGstin: null,
          placeOfSupply: '7',
          taxableValuePaise: 200000,
          igstPaise: 36000,
        },
        // Inter-state unregistered CN -> Delhi (07), subtracts
        {
          docType: 'credit_note',
          buyerType: 'unregistered',
          placeOfSupply: '07',
          taxableValuePaise: 50000,
          igstPaise: 9000,
        },
        // Inter-state composition -> Delhi (07)
        {
          docType: 'tax_invoice',
          buyerType: 'composition',
          buyerGstin: '07AAACC1234D1Z5',
          placeOfSupply: '07',
          taxableValuePaise: 100000,
          igstPaise: 18000,
        },
        // Inter-state UIN -> Gujarat (24)
        {
          docType: 'tax_invoice',
          buyerType: 'uin',
          buyerGstin: '2419USA00001UN1',
          placeOfSupply: '24',
          taxableValuePaise: 300000,
          igstPaise: 54000,
        },
        // Inter-state B2B (with GSTIN, no buyerType) -> excluded from Table 3.2
        {
          docType: 'tax_invoice',
          buyerGstin: '24AAACB2212M1Z8',
          placeOfSupply: '24',
          taxableValuePaise: 400000,
          igstPaise: 72000,
        },
        // Intra-state unregistered -> excluded from Table 3.2
        {
          docType: 'tax_invoice',
          buyerGstin: null,
          placeOfSupply: '27',
          taxableValuePaise: 150000,
          cgstPaise: 13500,
          sgstPaise: 13500,
        },
      ],
      '27'
    );

    expect(() => z.array(Gstr3bTable32RowSchema).parse(result.table32)).not.toThrow();
    expect(result.table32).toEqual([
      {
        placeOfSupply: '07',
        placeOfSupplyName: 'Delhi',
        unregisteredTaxablePaise: 150000,
        unregisteredIgstPaise: 27000,
        compositionTaxablePaise: 100000,
        compositionIgstPaise: 18000,
        uinTaxablePaise: 0,
        uinIgstPaise: 0,
      },
      {
        placeOfSupply: '24',
        placeOfSupplyName: 'Gujarat',
        unregisteredTaxablePaise: 0,
        unregisteredIgstPaise: 0,
        compositionTaxablePaise: 0,
        compositionIgstPaise: 0,
        uinTaxablePaise: 300000,
        uinIgstPaise: 54000,
      },
    ]);

    // 3.1(a) still includes all taxable outward supplies (including B2B & intra-state)
    expect(result.table31.outwardTaxable31a).toEqual({
      taxableValuePaise: 1100000, // 200k - 50k + 100k + 300k + 400k + 150k
      igstPaise: 171000, // 36k - 9k + 18k + 54k + 72k
      cgstPaise: 13500,
      sgstPaise: 13500,
      cessPaise: 0,
    });
  });

  it('throws if a non-integer float is passed for a paise field', () => {
    expect(() =>
      buildOutwardTables(
        [{ placeOfSupply: '27', taxableValuePaise: 100.5 }],
        '27'
      )
    ).toThrow(TypeError);
  });
});
