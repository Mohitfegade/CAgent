import { describe, it, expect } from 'vitest';
import {
  validateArithmetic,
  validateGstFields,
  validateConsistency,
  validateInvoice,
  deduplicateFlags,
  hasCriticalFlags,
  getPreviousFyStartIso,
} from '../validate';
import { ValidationFlag } from '../types';

describe('Validation Flags Utilities (deduplicateFlags & hasCriticalFlags)', () => {
  it('deduplicates flags keeping the highest severity', () => {
    const flags: ValidationFlag[] = [
      {
        code: 'supplier_gstin_missing',
        severity: 'warning',
        field: 'supplier_gstin',
        message: 'Warning message',
      },
      {
        code: 'supplier_gstin_missing',
        severity: 'critical',
        field: 'supplier_gstin',
        message: 'Critical message',
      },
      {
        code: 'hsn_missing',
        severity: 'info',
        field: 'line_items[0].hsn_code',
        message: 'Line 1 is missing HSN',
      },
    ];

    const deduplicated = deduplicateFlags(flags);
    expect(deduplicated).toHaveLength(2);
    const gstinFlag = deduplicated.find((f) => f.code === 'supplier_gstin_missing');
    expect(gstinFlag?.severity).toBe('critical');
    expect(gstinFlag?.message).toBe('Critical message');
  });

  it('correctly identifies critical flags', () => {
    expect(hasCriticalFlags([])).toBe(false);
    expect(
      hasCriticalFlags([
        { code: 'hsn_missing', severity: 'warning', message: 'HSN missing' },
      ])
    ).toBe(false);
    expect(
      hasCriticalFlags([
        { code: 'hsn_missing', severity: 'warning', message: 'HSN missing' },
        { code: 'supplier_gstin_invalid', severity: 'critical', message: 'Invalid GSTIN' },
      ])
    ).toBe(true);
  });
});

describe('Arithmetic Validation (validateArithmetic)', () => {
  it('passes when line math, totals, and grand total match exactly', () => {
    const invoice = {
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 1180,
    };
    const lines = [
      {
        line_number: 1,
        taxable_value: 1000,
        tax_rate: 18,
        cgst: 90,
        sgst: 90,
        total_amount: 1180,
      },
    ];

    const flags = validateArithmetic(invoice, lines);
    expect(flags).toHaveLength(0);
  });

  it('tolerates minor rounding differences within statutory tolerances', () => {
    // Difference of 0.50 on line (within MONEY_TOLERANCE_LINE = 1.00)
    // Difference of 1.50 on totals (within MONEY_TOLERANCE_TOTALS = 2.00)
    const invoice = {
      taxable_value: 1001.5,
      cgst: 90.25,
      sgst: 90.25,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 1182,
    };
    const lines = [
      {
        line_number: 1,
        taxable_value: 1000,
        tax_rate: 18, // expected tax: 180, actual: 180.50 (diff: 0.50 <= 1.00)
        cgst: 90.25,
        sgst: 90.25,
        total_amount: 1180.5,
      },
    ];

    const flags = validateArithmetic(invoice, lines);
    expect(flags).toHaveLength(0);
  });

  it('flags line_math_mismatch when tax calculation exceeds tolerance', () => {
    const invoice = {
      taxable_value: 1000,
      cgst: 125,
      sgst: 125,
      total: 1250,
    };
    const lines = [
      {
        line_number: 1,
        taxable_value: 1000,
        tax_rate: 18, // 18% of 1000 is 180, but actual is 250 (diff: 70 > 1.00)
        cgst: 125,
        sgst: 125,
        total_amount: 1250,
      },
    ];

    const flags = validateArithmetic(invoice, lines);
    const lineFlag = flags.find((f) => f.code === 'line_math_mismatch');
    expect(lineFlag).toBeDefined();
    expect(lineFlag?.field).toBe('line_items[0]');
    expect(lineFlag?.expected).toBe(180);
    expect(lineFlag?.actual).toBe(250);
  });

  it('flags totals_mismatch when sum of lines differs from header taxable', () => {
    const invoice = {
      taxable_value: 1500, // diff of 500 > 2.00
      cgst: 90,
      sgst: 90,
      total: 1680,
    };
    const lines = [
      {
        line_number: 1,
        taxable_value: 1000,
        tax_rate: 18,
        cgst: 90,
        sgst: 90,
        total_amount: 1180,
      },
    ];

    const flags = validateArithmetic(invoice, lines);
    const totalsFlag = flags.find((f) => f.code === 'totals_mismatch');
    expect(totalsFlag).toBeDefined();
    expect(totalsFlag?.expected).toBe(1000);
    expect(totalsFlag?.actual).toBe(1500);
  });

  it('flags grand_total_mismatch when header components do not balance', () => {
    const invoice = {
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      round_off: 0,
      total: 1300, // Expected 1180, got 1300 (diff: 120 > 2.00)
    };
    const lines = [
      {
        taxable_value: 1000,
        tax_rate: 18,
        cgst: 90,
        sgst: 90,
      },
    ];

    const flags = validateArithmetic(invoice, lines);
    const grandFlag = flags.find((f) => f.code === 'grand_total_mismatch');
    expect(grandFlag).toBeDefined();
    expect(grandFlag?.severity).toBe('critical');
    expect(grandFlag?.expected).toBe(1180);
    expect(grandFlag?.actual).toBe(1300);
  });

  it('handles credit notes with negative amounts correctly', () => {
    const invoice = {
      taxable_value: -1000,
      cgst: -90,
      sgst: -90,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: -1180,
      is_credit_note: true,
    };
    const lines = [
      {
        taxable_value: -1000,
        tax_rate: 18,
        cgst: -90,
        sgst: -90,
        total_amount: -1180,
      },
    ];

    const flags = validateArithmetic(invoice, lines);
    expect(flags).toHaveLength(0);
  });
});

describe('GST Fields & Statutory Rules (validateGstFields)', () => {
  // Valid Maharashtra GSTIN (state 27, PAN AAPFU0939F, 4th char F: Firm)
  const supplierGstinMh = '27AAPFU0939F1ZV';
  // Valid Delhi GSTIN (state 07, PAN AABCB1234D, 4th char C: Company)
  // Let's use valid Delhi GSTIN: 07AAACG0532N1ZP
  const buyerGstinDl = '07AAACG0532N1ZP';

  it('flags missing supplier GSTIN as critical', () => {
    const invoice = {
      supplier_gstin: '',
      place_of_supply: '27',
    };
    const flags = validateGstFields(invoice);
    expect(flags.some((f) => f.code === 'supplier_gstin_missing' && f.severity === 'critical')).toBe(true);
  });

  it('flags invalid supplier GSTIN format/checksum as critical', () => {
    const invoice = {
      supplier_gstin: '27INVALIDGSTIN1Z',
    };
    const flags = validateGstFields(invoice);
    expect(flags.some((f) => f.code === 'supplier_gstin_invalid' && f.severity === 'critical')).toBe(true);
  });

  it('flags missing buyer GSTIN as warning', () => {
    const invoice = {
      supplier_gstin: supplierGstinMh,
      buyer_gstin: '',
    };
    const flags = validateGstFields(invoice);
    expect(flags.some((f) => f.code === 'buyer_gstin_missing' && f.severity === 'warning')).toBe(true);
  });

  it('flags buyer_gstin_mismatch when invoice buyer does not match clientContext', () => {
    const invoice = {
      supplier_gstin: supplierGstinMh,
      buyer_gstin: buyerGstinDl,
    };
    const clientContext = {
      gstin: '27AAAAA0000A1Z5',
    };
    const flags = validateGstFields(invoice, [], clientContext);
    const flag = flags.find((f) => f.code === 'buyer_gstin_mismatch');
    expect(flag).toBeDefined();
    expect(flag?.severity).toBe('critical');
    expect(flag?.expected).toBe('27AAAAA0000A1Z5');
    expect(flag?.actual).toBe(buyerGstinDl);
  });

  it('flags sole_proprietor_data with severity info when PAN 4th char is P', () => {
    // In GSTIN 27AABPP1234F1Z..., PAN is AABPP1234F, char 4 is 'P' (index 5)
    // Let's create an invoice where buyer has 'P' at index 5
    const solePropGstin = '27AABPP1234F1Z1';
    const invoice = {
      supplier_gstin: supplierGstinMh,
      buyer_gstin: solePropGstin,
    };
    const flags = validateGstFields(invoice);
    const solePropFlag = flags.find((f) => f.code === 'sole_proprietor_data');
    expect(solePropFlag).toBeDefined();
    expect(solePropFlag?.severity).toBe('info');
    expect(solePropFlag?.field).toBe('buyer_gstin');
  });

  it('flags entity_type_mismatch when PAN 4th char conflicts with client constitution', () => {
    // buyerGstinDl has PAN AAACG0532N -> 4th char is 'C' (Company)
    const invoice = {
      supplier_gstin: supplierGstinMh,
      buyer_gstin: buyerGstinDl,
    };
    const clientContext = {
      gstin: buyerGstinDl,
      constitution: 'partnership', // Expected 'F' but got 'C'
    };
    const flags = validateGstFields(invoice, [], clientContext);
    const entityFlag = flags.find((f) => f.code === 'entity_type_mismatch');
    expect(entityFlag).toBeDefined();
    expect(entityFlag?.severity).toBe('warning');
    expect(entityFlag?.actual).toBe('C');
  });

  describe('State Tax Type Consistency (Intra-state vs Inter-state)', () => {
    it('passes for intra-state supply with CGST and SGST', () => {
      const invoice = {
        supplier_gstin: supplierGstinMh, // state 27
        place_of_supply: '27',
        cgst: 90,
        sgst: 90,
        igst: 0,
      };
      const flags = validateGstFields(invoice);
      expect(flags.filter((f) => f.code === 'state_tax_type_mismatch')).toHaveLength(0);
    });

    it('flags state_tax_type_mismatch for intra-state supply charged with IGST', () => {
      const invoice = {
        supplier_gstin: supplierGstinMh, // state 27
        place_of_supply: '27',
        cgst: 0,
        sgst: 0,
        igst: 180, // Invalid: IGST charged on intra-state supply
      };
      const flags = validateGstFields(invoice);
      const flag = flags.find((f) => f.code === 'state_tax_type_mismatch');
      expect(flag).toBeDefined();
      expect(flag?.severity).toBe('critical');
      expect(flag?.field).toBe('igst');
    });

    it('flags state_tax_type_mismatch when intra-state has CGST but missing SGST', () => {
      const invoice = {
        supplier_gstin: supplierGstinMh,
        place_of_supply: '27',
        cgst: 90,
        sgst: 0,
        igst: 0,
      };
      const flags = validateGstFields(invoice);
      expect(flags.some((f) => f.code === 'state_tax_type_mismatch' && f.field === 'sgst')).toBe(true);
    });

    it('passes for inter-state supply with IGST', () => {
      const invoice = {
        supplier_gstin: supplierGstinMh, // state 27
        place_of_supply: '07', // Delhi
        cgst: 0,
        sgst: 0,
        igst: 180,
      };
      const flags = validateGstFields(invoice);
      expect(flags.filter((f) => f.code === 'state_tax_type_mismatch')).toHaveLength(0);
    });

    it('flags state_tax_type_mismatch for inter-state supply charged with CGST/SGST', () => {
      const invoice = {
        supplier_gstin: supplierGstinMh, // state 27
        place_of_supply: '07', // Delhi
        cgst: 90, // Invalid: CGST/SGST on inter-state
        sgst: 90,
        igst: 0,
      };
      const flags = validateGstFields(invoice);
      const flag = flags.find((f) => f.code === 'state_tax_type_mismatch');
      expect(flag).toBeDefined();
      expect(flag?.severity).toBe('critical');
    });
  });

  describe('Line Tax Rate & HSN Code Validation', () => {
    it('accepts statutory GST rates (0, 0.25, 3, 5, 12, 18, 28, 40)', () => {
      const lines = [
        { hsn_code: '1234', tax_rate: 18 },
        { hsn_code: '5678', tax_rate: 5 },
        { hsn_code: '9999', tax_rate: 0 },
        { hsn_code: '7102', tax_rate: 0.25 },
      ];
      const invoice = { supplier_gstin: supplierGstinMh };
      const flags = validateGstFields(invoice, lines);
      expect(flags.filter((f) => f.code === 'unusual_tax_rate')).toHaveLength(0);
    });

    it('flags unusual_tax_rate for non-statutory GST rates', () => {
      const lines = [
        { hsn_code: '1234', tax_rate: 15 }, // 15% is not a standard Indian GST rate
      ];
      const invoice = { supplier_gstin: supplierGstinMh };
      const flags = validateGstFields(invoice, lines);
      const flag = flags.find((f) => f.code === 'unusual_tax_rate');
      expect(flag).toBeDefined();
      expect(flag?.severity).toBe('warning');
      expect(flag?.actual).toBe(15);
    });

    it('flags hsn_missing when line item lacks HSN / SAC code', () => {
      const lines = [
        { hsn_code: '', tax_rate: 18 },
        { tax_rate: 18 },
      ];
      const invoice = { supplier_gstin: supplierGstinMh };
      const flags = validateGstFields(invoice, lines);
      const hsnFlags = flags.filter((f) => f.code === 'hsn_missing');
      expect(hsnFlags).toHaveLength(2);
      expect(hsnFlags[0].field).toBe('line_items[0].hsn_code');
    });
  });
});

describe('Consistency Validation (validateConsistency)', () => {
  const refDate = '2024-11-15T00:00:00Z'; // November 2024 (FY 2024-25)

  it('calculates the correct previous FY start cutoff date', () => {
    // Reference date: Nov 2024 -> month 11 >= 4 -> previous FY started 2023-04-01
    expect(getPreviousFyStartIso(new Date('2024-11-15T00:00:00Z'))).toBe('2023-04-01');
    // Reference date: Feb 2025 -> month 2 < 4 -> previous FY started 2023-04-01
    expect(getPreviousFyStartIso(new Date('2025-02-15T00:00:00Z'))).toBe('2023-04-01');
    // Reference date: May 2025 -> month 5 >= 4 -> previous FY started 2024-04-01
    expect(getPreviousFyStartIso(new Date('2025-05-01T00:00:00Z'))).toBe('2024-04-01');
  });

  it('flags missing and unreadable dates', () => {
    expect(
      validateConsistency({ invoice_no: 'INV-1' }, { currentDate: refDate })
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'date_missing', severity: 'critical' }),
      ])
    );

    expect(
      validateConsistency(
        { invoice_no: 'INV-1', invoice_date: '31-Feb-2024' },
        { currentDate: refDate }
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'date_unreadable', severity: 'critical' }),
      ])
    );
  });

  it('flags date_in_future when invoice date is after reference date', () => {
    const invoice = {
      invoice_no: 'INV-1',
      invoice_date: '2024-11-20', // Future relative to 2024-11-15
    };
    const flags = validateConsistency(invoice, { currentDate: refDate });
    const flag = flags.find((f) => f.code === 'date_in_future');
    expect(flag).toBeDefined();
    expect(flag?.severity).toBe('critical');
  });

  it('flags date_very_old when invoice date is before April 1 of previous FY', () => {
    const invoice = {
      invoice_no: 'INV-1',
      invoice_date: '2023-03-31', // Older than 2023-04-01
    };
    const flags = validateConsistency(invoice, { currentDate: refDate });
    const flag = flags.find((f) => f.code === 'date_very_old');
    expect(flag).toBeDefined();
    expect(flag?.severity).toBe('warning');
  });

  it('passes valid dates within current or previous FY', () => {
    const invoice = {
      invoice_no: 'INV-1',
      invoice_date: '2023-05-10', // Within previous FY
    };
    const flags = validateConsistency(invoice, { currentDate: refDate });
    expect(flags.filter((f) => f.code === 'date_very_old' || f.code === 'date_in_future')).toHaveLength(0);
  });

  it('flags not_a_tax_invoice when document is a Bill of Supply', () => {
    const invoice1 = {
      invoice_no: 'BOS-01',
      invoice_date: '2024-10-10',
      is_bill_of_supply: true,
    };
    const flags1 = validateConsistency(invoice1, { currentDate: refDate });
    expect(flags1.some((f) => f.code === 'not_a_tax_invoice')).toBe(true);

    const invoice2 = {
      invoice_no: 'BOS-02',
      invoice_date: '2024-10-10',
      is_tax_invoice: false,
    };
    const flags2 = validateConsistency(invoice2, { currentDate: refDate });
    expect(flags2.some((f) => f.code === 'not_a_tax_invoice')).toBe(true);
  });

  it('flags missing invoice number', () => {
    const invoice = {
      invoice_date: '2024-10-10',
    };
    const flags = validateConsistency(invoice, { currentDate: refDate });
    expect(flags.some((f) => f.code === 'invoice_no_missing')).toBe(true);
  });
});

describe('Composite Invoice Validation (validateInvoice)', () => {
  it('aggregates and deduplicates all validation flags across domains', () => {
    const invoice = {
      invoice_no: '',
      invoice_date: '2099-01-01',
      supplier_gstin: '',
      buyer_gstin: '',
      taxable_value: 1000,
      total: 5000,
    };

    const flags = validateInvoice(invoice);
    expect(flags.length).toBeGreaterThan(0);
    expect(flags.some((f) => f.code === 'invoice_no_missing')).toBe(true);
    expect(flags.some((f) => f.code === 'supplier_gstin_missing')).toBe(true);
    expect(flags.some((f) => f.code === 'date_in_future')).toBe(true);
    expect(hasCriticalFlags(flags)).toBe(true);
  });
});
