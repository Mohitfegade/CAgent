import { describe, it, expect } from 'vitest';
import { createHash } from 'crypto';
import {
  generateGstr1Json,
  formatGstnDate,
  computeTaxSplit,
  isValidGstRate,
  STATUTORY_GST_RATES,
  GSTR1_MANDATORY_LABEL,
  GSTR1_STRICT_DISCLAIMER,
  GSTR1_LIABILITY_NOTE,
  type Gstr1ExportInput,
} from '../gstr1-json';

describe('GSTR-1 JSON Generator: Hand-crafted Fixture Parity', () => {
  const sampleInput: Gstr1ExportInput = {
    gstin: '27AABCS1429B1Z1',
    fp: '042026',
    cur_gt: 0.0,
    gt: 0.0,
    version: 'GSTR1_V1.0',
    b2b: [
      {
        ctin: '27AAACW1234A1Z5',
        cflag: 'N',
        inv: [
          {
            inum: 'INV-001',
            idt: '15-04-2026',
            val: 11800.0,
            pos: '27',
            rchrg: 'N',
            inv_typ: 'R',
            itms: [
              {
                num: 1,
                itm_det: {
                  rt: 18.0,
                  txval: 10000.0,
                  iamt: 0.0,
                  camt: 900.0,
                  samt: 900.0,
                  csamt: 0.0,
                },
              },
            ],
          },
        ],
      },
    ],
    cdnr: [
      {
        ctin: '27AAACW1234A1Z5',
        cflag: 'N',
        nt: [
          {
            ntty: 'C',
            nt_num: 'CRN-001',
            nt_dt: '20-04-2026',
            val: 2360.0,
            pos: '27',
            rchrg: 'N',
            inv_typ: 'R',
            p_gst: 'N',
            ont_num: 'INV-001',
            ont_dt: '15-04-2026',
            itms: [
              {
                num: 1,
                itm_det: {
                  rt: 18.0,
                  txval: 2000.0,
                  iamt: 0.0,
                  camt: 180.0,
                  samt: 180.0,
                  csamt: 0.0,
                },
              },
            ],
          },
        ],
      },
    ],
  };

  it('matches official GSTN schema hierarchy and expected structure', () => {
    const { json, payloadHash, summary } = generateGstr1Json(sampleInput);
    const parsed = JSON.parse(json);

    // Root schema assertions
    expect(parsed.gstin).toBe('27AABCS1429B1Z1');
    expect(parsed.fp).toBe('042026');
    expect(parsed.cur_gt).toBe(0.0);
    expect(parsed.gt).toBe(0.0);
    expect(parsed.version).toBe('GSTR1_V1.0');
    expect(parsed.label).toBe(GSTR1_MANDATORY_LABEL);
    expect(parsed.disclaimer).toBe(GSTR1_STRICT_DISCLAIMER);
    expect(parsed.liability_note).toBe(GSTR1_LIABILITY_NOTE);
    expect(parsed.hash).toMatch(/^[a-f0-9]{64}$/);

    // B2B Section
    expect(parsed.b2b).toHaveLength(1);
    expect(parsed.b2b[0].ctin).toBe('27AAACW1234A1Z5');
    expect(parsed.b2b[0].cflag).toBe('N');
    expect(parsed.b2b[0].inv).toHaveLength(1);

    const inv = parsed.b2b[0].inv[0];
    expect(inv.inum).toBe('INV-001');
    expect(inv.idt).toBe('15-04-2026');
    expect(inv.val).toBe(11800.0);
    expect(inv.pos).toBe('27');
    expect(inv.rchrg).toBe('N');
    expect(inv.inv_typ).toBe('R');
    expect(inv.itms).toHaveLength(1);
    expect(inv.itms[0].num).toBe(1);
    expect(inv.itms[0].itm_det).toEqual({
      rt: 18.0,
      txval: 10000.0,
      iamt: 0.0,
      camt: 900.0,
      samt: 900.0,
      csamt: 0.0,
    });

    // CDNR Section
    expect(parsed.cdnr).toHaveLength(1);
    expect(parsed.cdnr[0].ctin).toBe('27AAACW1234A1Z5');
    expect(parsed.cdnr[0].cflag).toBe('N');
    expect(parsed.cdnr[0].nt).toHaveLength(1);

    const nt = parsed.cdnr[0].nt[0];
    expect(nt.ntty).toBe('C');
    expect(nt.nt_num).toBe('CRN-001');
    expect(nt.nt_dt).toBe('20-04-2026');
    expect(nt.val).toBe(2360.0);
    expect(nt.pos).toBe('27');
    expect(nt.rchrg).toBe('N');
    expect(nt.inv_typ).toBe('R');
    expect(nt.p_gst).toBe('N');
    expect(nt.ont_num).toBe('INV-001');
    expect(nt.ont_dt).toBe('15-04-2026');
    expect(nt.itms).toHaveLength(1);
    expect(nt.itms[0].num).toBe(1);
    expect(nt.itms[0].itm_det).toEqual({
      rt: 18.0,
      txval: 2000.0,
      iamt: 0.0,
      camt: 180.0,
      samt: 180.0,
      csamt: 0.0,
    });

    // Hash check
    expect(payloadHash).toBe(createHash('sha256').update(json, 'utf8').digest('hex'));

    // Summary verification
    expect(summary.b2bInvoiceCount).toBe(1);
    expect(summary.b2bRecipientCount).toBe(1);
    expect(summary.cdnrNoteCount).toBe(1);
    expect(summary.totalTaxableValue).toBe(12000.0);
    expect(summary.totalCgst).toBe(1080.0);
    expect(summary.totalSgst).toBe(1080.0);
    expect(summary.totalIgst).toBe(0.0);
    expect(summary.totalValue).toBe(14160.0);
  });
});

describe('GSTR-1 Date Formatting: DD-MM-YYYY Strictness', () => {
  it('formats various date representations to DD-MM-YYYY', () => {
    expect(formatGstnDate('2026-04-15')).toBe('15-04-2026');
    expect(formatGstnDate('15-04-2026')).toBe('15-04-2026');
    expect(formatGstnDate('15/04/2026')).toBe('15-04-2026');
    expect(formatGstnDate(new Date(Date.UTC(2026, 3, 15)))).toBe('15-04-2026');
    expect(formatGstnDate('2026-11-01T12:00:00Z')).toBe('01-11-2026');
  });

  it('ensures all dates inside generated JSON match DD-MM-YYYY regex', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
      invoices: [
        {
          inum: 'INV-101',
          idt: '2026-04-02',
          ctin: '27AAACW1234A1Z5',
          taxable_value: 5000,
          tax_rate: 18,
        },
        {
          inum: 'INV-102',
          idt: '05/04/2026',
          ctin: '27AAACW1234A1Z5',
          taxable_value: 3000,
          tax_rate: 12,
        },
      ],
      creditNotes: [
        {
          nt_num: 'CN-101',
          nt_dt: '2026-04-25',
          ctin: '27AAACW1234A1Z5',
          ont_num: 'INV-101',
          ont_dt: '2026-04-02',
          taxable_value: 1000,
          tax_rate: 18,
        },
      ],
    });

    const parsed = JSON.parse(result.json);
    const dateRegex = /^\d{2}-\d{2}-\d{4}$/;

    for (const group of parsed.b2b) {
      for (const inv of group.inv) {
        expect(inv.idt).toMatch(dateRegex);
      }
    }

    for (const group of parsed.cdnr) {
      for (const note of group.nt) {
        expect(note.nt_dt).toMatch(dateRegex);
        if (note.ont_dt) {
          expect(note.ont_dt).toMatch(dateRegex);
        }
      }
    }
  });

  it('throws on invalid or unparseable dates', () => {
    expect(() => formatGstnDate('')).toThrow('Invoice date cannot be empty');
    expect(() => formatGstnDate('not-a-date')).toThrow('Unable to format statutory date');
  });
});

describe('GSTR-1 Tax Split Computation: Intra-state vs Inter-state', () => {
  const supplierGstin = '27AABCS1429B1Z1'; // State 27 (Maharashtra)

  it('loads statutory GST rates from rules table without hardcoding', () => {
    expect(STATUTORY_GST_RATES).toContain(0);
    expect(STATUTORY_GST_RATES).toContain(5);
    expect(STATUTORY_GST_RATES).toContain(12);
    expect(STATUTORY_GST_RATES).toContain(18);
    expect(STATUTORY_GST_RATES).toContain(28);
    expect(isValidGstRate(18)).toBe(true);
    expect(isValidGstRate(5)).toBe(true);
    expect(isValidGstRate(17.5)).toBe(false); // Invalid rate rejected
  });

  it('correctly computes intra-state tax split (CGST + SGST, zero IGST)', () => {
    // POS = '27' matches supplier state 27
    const result = computeTaxSplit({
      txval: 10000.0,
      rt: 18.0,
      pos: '27',
      supplierGstin,
    });

    expect(result.isIntraState).toBe(true);
    expect(result.iamt).toBe(0.0);
    expect(result.camt).toBe(900.0);
    expect(result.samt).toBe(900.0);
    expect(result.csamt).toBe(0.0);
  });

  it('correctly computes inter-state tax split (IGST only, zero CGST/SGST)', () => {
    // POS = '24' (Gujarat) does not match supplier state 27
    const result = computeTaxSplit({
      txval: 10000.0,
      rt: 18.0,
      pos: '24',
      supplierGstin,
    });

    expect(result.isIntraState).toBe(false);
    expect(result.iamt).toBe(1800.0);
    expect(result.camt).toBe(0.0);
    expect(result.samt).toBe(0.0);
    expect(result.csamt).toBe(0.0);
  });

  it('computes 5% rate tax split accurately using integer paise', () => {
    const intra = computeTaxSplit({
      txval: 2500.0,
      rt: 5.0,
      pos: '27',
      supplierGstin,
    });
    // 2500 * 2.5% = 62.50
    expect(intra.camt).toBe(62.5);
    expect(intra.samt).toBe(62.5);
    expect(intra.iamt).toBe(0.0);

    const inter = computeTaxSplit({
      txval: 2500.0,
      rt: 5.0,
      pos: '29',
      supplierGstin,
    });
    // 2500 * 5% = 125.00
    expect(inter.iamt).toBe(125.0);
    expect(inter.camt).toBe(0.0);
    expect(inter.samt).toBe(0.0);
  });

  it('computes 12% and 28% rate splits accurately', () => {
    const r12 = computeTaxSplit({
      txval: 1000.0,
      rt: 12.0,
      pos: '27',
      supplierGstin,
    });
    expect(r12.camt).toBe(60.0);
    expect(r12.samt).toBe(60.0);

    const r28 = computeTaxSplit({
      txval: 1000.0,
      rt: 28.0,
      pos: '07', // Delhi
      supplierGstin,
    });
    expect(r28.iamt).toBe(280.0);
    expect(r28.camt).toBe(0.0);
  });

  it('rejects invalid or unapproved tax rates', () => {
    expect(() =>
      computeTaxSplit({
        txval: 1000,
        rt: 13.5, // non-statutory rate
        pos: '27',
        supplierGstin,
      })
    ).toThrow(/Statutory GST rate 13.5% is invalid/);
  });
});

describe('GSTR-1 CDNR Generation: Registered Credit & Debit Notes', () => {
  it('generates CDNR notes with nt_num, nt_dt, p_gst, ont_num, ont_dt, val, itms', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
      creditNotes: [
        {
          nt_num: 'CN-2026-01',
          nt_dt: '20-04-2026',
          ntty: 'C',
          p_gst: 'N',
          ont_num: 'INV-2026-001',
          ont_dt: '15-04-2026',
          ctin: '27AAACW1234A1Z5',
          pos: '27',
          taxable_value: 5000,
          tax_rate: 18,
        },
      ],
    });

    const parsed = JSON.parse(result.json);
    expect(parsed.cdnr).toHaveLength(1);
    const note = parsed.cdnr[0].nt[0];

    expect(note.nt_num).toBe('CN-2026-01');
    expect(note.nt_dt).toBe('20-04-2026');
    expect(note.ntty).toBe('C');
    expect(note.p_gst).toBe('N');
    expect(note.ont_num).toBe('INV-2026-001');
    expect(note.ont_dt).toBe('15-04-2026');
    expect(note.val).toBe(5900.0);
    expect(note.itms).toHaveLength(1);
    expect(note.itms[0].itm_det).toEqual({
      rt: 18.0,
      txval: 5000.0,
      iamt: 0.0,
      camt: 450.0,
      samt: 450.0,
      csamt: 0.0,
    });
  });

  it('omits ont_num and ont_dt when not applicable', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
      creditNotes: [
        {
          nt_num: 'CN-STANDALONE',
          nt_dt: '22-04-2026',
          ntty: 'C',
          ctin: '24BBBCW5678B2Z9',
          pos: '24', // Inter-state
          taxable_value: 1000,
          tax_rate: 18,
        },
      ],
    });

    const parsed = JSON.parse(result.json);
    const note = parsed.cdnr[0].nt[0];
    expect(note.ont_num).toBeUndefined();
    expect(note.ont_dt).toBeUndefined();
    expect(note.pos).toBe('24');
    expect(note.itms[0].itm_det.iamt).toBe(180.0);
    expect(note.itms[0].itm_det.camt).toBe(0.0);
  });

  it('supports debit notes (ntty: "D")', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
      creditNotes: [
        {
          nt_num: 'DN-2026-01',
          nt_dt: '25-04-2026',
          ntty: 'D',
          ctin: '27AAACW1234A1Z5',
          taxable_value: 2000,
          tax_rate: 12,
        },
      ],
    });

    const parsed = JSON.parse(result.json);
    expect(parsed.cdnr[0].nt[0].ntty).toBe('D');
    expect(parsed.cdnr[0].nt[0].val).toBe(2240.0);
  });
});

describe('GSTR-1 Statutory Disclaimers & Outward Liability Note', () => {
  it('includes mandatory label property for offline tool test', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
    });

    const parsed = JSON.parse(result.json);
    expect(parsed.label).toBe('Preview: test in the official offline tool before use');
  });

  it('includes strict disclaimer never claiming portal acceptance', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
    });

    const parsed = JSON.parse(result.json);
    expect(parsed.disclaimer).toContain('Never claim direct portal acceptance without offline tool validation');
    expect(parsed.disclaimer).toContain('test in the official offline tool before use');
  });

  it('includes statutory note on outward liability and GSTR-1A', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
    });

    const parsed = JSON.parse(result.json);
    expect(parsed.liability_note).toBe(
      'No editable outward liability. Corrections go through a GSTR-1A note.'
    );
  });
});

describe('GSTR-1 Cryptographic Hash & Determinism', () => {
  const testInput: Gstr1ExportInput = {
    gstin: '27AABCS1429B1Z1',
    fp: '042026',
    invoices: [
      {
        inum: 'INV-001',
        idt: '15-04-2026',
        ctin: '27AAACW1234A1Z5',
        taxable_value: 10000,
        tax_rate: 18,
      },
      {
        inum: 'INV-002',
        idt: '18-04-2026',
        ctin: '24BBBCW5678B2Z9',
        pos: '24',
        taxable_value: 5000,
        tax_rate: 12,
      },
    ],
    creditNotes: [
      {
        nt_num: 'CN-001',
        nt_dt: '22-04-2026',
        ctin: '27AAACW1234A1Z5',
        taxable_value: 1000,
        tax_rate: 18,
      },
    ],
  };

  it('produces 100% deterministic json output and payloadHash across multiple calls', () => {
    const run1 = generateGstr1Json(testInput);
    const run2 = generateGstr1Json(testInput);
    const run3 = generateGstr1Json(testInput);

    expect(run1.json).toBe(run2.json);
    expect(run2.json).toBe(run3.json);

    expect(run1.payloadHash).toBe(run2.payloadHash);
    expect(run2.payloadHash).toBe(run3.payloadHash);

    const parsed1 = JSON.parse(run1.json);
    const parsed2 = JSON.parse(run2.json);
    expect(parsed1.hash).toBe(parsed2.hash);
  });

  it('computes valid SHA-256 hex string for payloadHash', () => {
    const run = generateGstr1Json(testInput);
    const expectedHash = createHash('sha256').update(run.json, 'utf8').digest('hex');

    expect(run.payloadHash).toBe(expectedHash);
    expect(run.payloadHash).toHaveLength(64);
    expect(run.payloadHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('detects modifications and produces different hash', () => {
    const run1 = generateGstr1Json(testInput);

    const modifiedInput: Gstr1ExportInput = {
      ...testInput,
      invoices: [
        {
          ...testInput.invoices![0],
          taxable_value: 10001, // 1 rupee difference
        },
        testInput.invoices![1],
      ],
    };

    const run2 = generateGstr1Json(modifiedInput);
    expect(run1.payloadHash).not.toBe(run2.payloadHash);
  });
});

describe('GSTR-1 Multi-Buyer Grouping & Summary Aggregation', () => {
  it('automatically groups flat invoices and credit notes by buyer ctin', () => {
    const result = generateGstr1Json({
      gstin: '27AABCS1429B1Z1',
      fp: '042026',
      invoices: [
        { inum: 'INV-1', idt: '01-04-2026', ctin: '27AAACW1111A1Z1', taxable_value: 1000, tax_rate: 18 },
        { inum: 'INV-2', idt: '02-04-2026', ctin: '24BBBCW2222B1Z2', pos: '24', taxable_value: 2000, tax_rate: 18 },
        { inum: 'INV-3', idt: '03-04-2026', ctin: '27AAACW1111A1Z1', taxable_value: 3000, tax_rate: 18 },
      ],
      creditNotes: [
        { nt_num: 'CN-1', nt_dt: '10-04-2026', ctin: '27AAACW1111A1Z1', taxable_value: 500, tax_rate: 18 },
      ],
    });

    const parsed = JSON.parse(result.json);

    // Grouping checks
    expect(parsed.b2b).toHaveLength(2); // Two unique buyers
    const group1 = parsed.b2b.find((g: { ctin: string }) => g.ctin === '27AAACW1111A1Z1');
    const group2 = parsed.b2b.find((g: { ctin: string }) => g.ctin === '24BBBCW2222B1Z2');

    expect(group1).toBeDefined();
    expect(group1.inv).toHaveLength(2); // INV-1 and INV-3 grouped
    expect(group2).toBeDefined();
    expect(group2.inv).toHaveLength(1); // INV-2

    // CDNR grouping checks
    expect(parsed.cdnr).toHaveLength(1);
    expect(parsed.cdnr[0].ctin).toBe('27AAACW1111A1Z1');
    expect(parsed.cdnr[0].nt).toHaveLength(1);

    // Summary checks
    expect(result.summary.b2bCount).toBe(3);
    expect(result.summary.b2bRecipientCount).toBe(2);
    expect(result.summary.cdnrCount).toBe(1);
    expect(result.summary.cdnrRecipientCount).toBe(1);
    expect(result.summary.totalTaxableValue).toBe(6500.0);
  });
});
