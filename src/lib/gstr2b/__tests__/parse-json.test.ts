import { describe, it, expect } from 'vitest';
import { normalizeInvoiceNo, parsePortalDate } from '../normalize';
import { parseGstr2bJson, Gstr2bParseError } from '../parse-json';

describe('GSTR-2B Normalization: normalizeInvoiceNo', () => {
  it('uppercases and strips common punctuation and whitespace', () => {
    expect(normalizeInvoiceNo('inv-2026-088')).toBe('INV202688');
    expect(normalizeInvoiceNo('  INV / 2026 / 088  ')).toBe('INV202688');
    expect(normalizeInvoiceNo('25-26/089')).toBe('252689');
    expect(normalizeInvoiceNo('2526/089')).toBe('252689');
  });

  it('strips leading zeros while keeping significant inner zeros', () => {
    expect(normalizeInvoiceNo('000123')).toBe('123');
    expect(normalizeInvoiceNo('0045/26')).toBe('4526');
    expect(normalizeInvoiceNo('INV-00100')).toBe('INV100');
  });

  it('handles edge cases: all zeros, empty string, null, undefined', () => {
    expect(normalizeInvoiceNo('00000')).toBe('0');
    expect(normalizeInvoiceNo('')).toBe('');
    expect(normalizeInvoiceNo(null)).toBe('');
    expect(normalizeInvoiceNo(undefined)).toBe('');
  });
});

describe('GSTR-2B Normalization: parsePortalDate', () => {
  it('converts DD-MM-YYYY and DD/MM/YYYY to ISO YYYY-MM-DD', () => {
    expect(parsePortalDate('14-05-2026')).toBe('2026-05-14');
    expect(parsePortalDate('01/10/2026')).toBe('2026-10-01');
    expect(parsePortalDate('2026-10-15')).toBe('2026-10-15');
  });
});

describe('GSTR-2B Portal JSON Parser: parseGstr2bJson', () => {
  const samplePortalPayload = {
    data: {
      gstin: '27AAPFU0939F1ZV',
      fp: '042026',
      gen_dt: '14-05-2026',
      docdata: {
        b2b: [
          {
            ctin: '27SUPPL1111S1Z8',
            trdnm: 'National Paper Mills Ltd',
            supfildt: '11-05-2026',
            inv: [
              {
                inum: 'INV-2026-088',
                idt: '15-04-2026',
                val: 11800.0,
                pos: '27',
                rchrg: 'N',
                inv_typ: 'R',
                items: [
                  {
                    num: 1,
                    txval: 10000.0,
                    rt: 18.0,
                    camt: 900.0,
                    samt: 900.0,
                    iamt: 0.0,
                    csamt: 0.0,
                  },
                ],
              },
            ],
          },
        ],
        cdnr: [
          {
            ctin: '27SUPPL1111S1Z8',
            trdnm: 'National Paper Mills Ltd',
            supfildt: '11-05-2026',
            nt: [
              {
                nt_num: 'CN-2026-01',
                nt_dt: '20-04-2026',
                val: 1180.0,
                ntty: 'C', // Credit note
                items: [
                  {
                    num: 1,
                    txval: 1000.0,
                    rt: 18.0,
                    camt: 90.0,
                    samt: 90.0,
                    iamt: 0.0,
                    csamt: 0.0,
                  },
                ],
              },
              {
                nt_num: 'DN-2026-01',
                nt_dt: '22-04-2026',
                val: 590.0,
                ntty: 'D', // Debit note
                items: [
                  {
                    num: 1,
                    txval: 500.0,
                    rt: 18.0,
                    camt: 45.0,
                    samt: 45.0,
                    iamt: 0.0,
                    csamt: 0.0,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  };

  it('parses wrapped official portal JSON into normalized records', () => {
    const result = parseGstr2bJson(samplePortalPayload);

    expect(result.recipientGstin).toBe('27AAPFU0939F1ZV');
    expect(result.returnPeriodFp).toBe('042026');
    expect(result.generatedOn).toBe('2026-05-14');
    expect(result.validatedAgainst).toBe('synthetic_only');

    expect(result.records).toHaveLength(3);

    // 1. Inward Invoice
    const invRecord = result.records.find((r) => r.doc_no === 'INV-2026-088');
    expect(invRecord).toBeDefined();
    expect(invRecord?.section).toBe('b2b');
    expect(invRecord?.doc_no_norm).toBe('INV202688');
    expect(invRecord?.doc_date).toBe('2026-04-15');
    expect(invRecord?.is_credit_note).toBe(false);
    expect(invRecord?.taxable_value).toBe(10000.0);
    expect(invRecord?.cgst).toBe(900.0);
    expect(invRecord?.sgst).toBe(900.0);

    // 2. Credit Note (sign inverted)
    const cnRecord = result.records.find((r) => r.doc_no === 'CN-2026-01');
    expect(cnRecord).toBeDefined();
    expect(cnRecord?.section).toBe('cdnr');
    expect(cnRecord?.doc_type).toBe('CRN');
    expect(cnRecord?.is_credit_note).toBe(true);
    expect(cnRecord?.taxable_value).toBe(-1000.0);
    expect(cnRecord?.cgst).toBe(-90.0);
    expect(cnRecord?.sgst).toBe(-90.0);

    // 3. Debit Note (sign positive)
    const dnRecord = result.records.find((r) => r.doc_no === 'DN-2026-01');
    expect(dnRecord).toBeDefined();
    expect(dnRecord?.section).toBe('cdnr');
    expect(dnRecord?.doc_type).toBe('DBN');
    expect(dnRecord?.is_credit_note).toBe(false);
    expect(dnRecord?.taxable_value).toBe(500.0);
    expect(dnRecord?.cgst).toBe(45.0);

    // Summary calculations
    expect(result.summary.totalRecords).toBe(3);
    expect(result.summary.b2bCount).toBe(1);
    expect(result.summary.cdnrCount).toBe(2);
    expect(result.summary.totalTaxable).toBe(9500.0); // 10000 - 1000 + 500
    expect(result.summary.totalCgst).toBe(855.0);     // 900 - 90 + 45
    expect(result.summary.totalSgst).toBe(855.0);
  });

  it('parses unwrapped JSON payload (direct gstin/fp/docdata)', () => {
    const rawDirect = samplePortalPayload.data;
    const result = parseGstr2bJson(rawDirect);
    expect(result.recipientGstin).toBe('27AAPFU0939F1ZV');
    expect(result.records).toHaveLength(3);
  });

  it('parses stringified JSON input', () => {
    const stringified = JSON.stringify(samplePortalPayload);
    const result = parseGstr2bJson(stringified);
    expect(result.recipientGstin).toBe('27AAPFU0939F1ZV');
    expect(result.summary.totalTaxable).toBe(9500.0);
  });

  it('throws Gstr2bParseError on malformed JSON string', () => {
    expect(() => parseGstr2bJson('INVALID_NON_JSON_CONTENT')).toThrow(Gstr2bParseError);
    expect(() => parseGstr2bJson('{ bad json')).toThrow(/Malformed JSON input/);
  });

  it('throws Gstr2bParseError when missing mandatory portal schema fields', () => {
    expect(() => parseGstr2bJson({ random: 'data' })).toThrow(/validation failed/);
    expect(() => parseGstr2bJson({ data: { gstin: '27AAPFU0939F1ZV', fp: 'INVALID' } })).toThrow(
      /validation failed/
    );
  });

  it('deduplicates duplicate rows in the same JSON batch', () => {
    const dupePayload = {
      ...samplePortalPayload.data,
      docdata: {
        b2b: [
          {
            ctin: '27SUPPL1111S1Z8',
            trdnm: 'National Paper Mills Ltd',
            inv: [
              {
                inum: 'INV-100',
                idt: '15-04-2026',
                items: [{ txval: 5000, rt: 18, camt: 450, samt: 450 }],
              },
              {
                inum: 'INV-100', // exact duplicate document number
                idt: '15-04-2026',
                items: [{ txval: 5000, rt: 18, camt: 450, samt: 450 }],
              },
            ],
          },
        ],
        cdnr: [],
      },
    };

    const res = parseGstr2bJson(dupePayload);
    expect(res.records).toHaveLength(1);
    expect(res.summary.totalRecords).toBe(1);
    expect(res.ignoredSections).toEqual([]);
  });

  it('tracks unsupported and unavailable GSTR-2B sections in ignoredSections while importing b2b and cdnr', () => {
    const payloadWithIgnored = {
      data: {
        gstin: '27AAPFU0939F1ZV',
        fp: '042026',
        gen_dt: '14-05-2026',
        docdata: {
          b2b: samplePortalPayload.data.docdata.b2b,
          cdnr: samplePortalPayload.data.docdata.cdnr,
          b2ba: [
            {
              ctin: '27SUPPL1111S1Z8',
              inv: [{ inum: 'AMEND-1', idt: '10-04-2026', items: [] }],
            },
          ],
          cdnra: [
            {
              ctin: '27SUPPL1111S1Z8',
              nt: [
                { nt_num: 'CNA-1', nt_dt: '11-04-2026', items: [] },
                { nt_num: 'CNA-2', nt_dt: '12-04-2026', items: [] },
              ],
            },
          ],
          isd: [
            {
              ctin: '27ISDSU0001A1Z1',
              doclist: [{ docnum: 'ISD-1' }, { docnum: 'ISD-2' }, { docnum: 'ISD-3' }],
            },
          ],
          isda: [],
          impg: [{ boenum: 'BOE-99', boedt: '05-04-2026' }],
          impgsez: [{ boenum: 'SEZ-1' }, { boenum: 'SEZ-2' }],
          ecom: [{ ctin: '27ECOMS1111A1Z1', inv: [{ inum: 'E-1' }] }],
          ecoma: [{ ctin: '27ECOMS1111A1Z1', inv: [{ inum: 'EA-1' }] }],
          b2b_unavl: [
            {
              ctin: '27SUPPL1111S1Z8',
              inv: [{ inum: 'U-1' }, { inum: 'U-2' }],
            },
          ],
          cdnr_unavl: [{ ctin: '27SUPPL1111S1Z8', nt: [{ nt_num: 'CNU-1' }] }],
          isd_unavl: [{ ctin: '27ISDSU0001A1Z1', doclist: [{ docnum: 'ISDU-1' }] }],
          impg_unavl: [{ boenum: 'BOEU-1' }],
        },
        itcunavl: {
          nonrevsup: {
            b2b: [{ ctin: '27SUPPL1111S1Z8', inv: [{ inum: 'NRS-1' }] }],
          },
        },
      },
    };

    const res = parseGstr2bJson(payloadWithIgnored);

    // Only b2b + cdnr imported into records
    expect(res.records).toHaveLength(3);
    expect(res.records.every((r) => r.section === 'b2b' || r.section === 'cdnr')).toBe(true);

    // Empty isda is omitted; all non-empty unsupported/unavailable sections are tracked
    const bySection = Object.fromEntries(res.ignoredSections.map((s) => [s.section, s]));
    expect(bySection.isda).toBeUndefined();
    expect(bySection.b2ba?.count).toBe(1);
    expect(bySection.cdnra?.count).toBe(2);
    expect(bySection.isd?.count).toBe(3);
    expect(bySection.impg?.count).toBe(1);
    expect(bySection.impgsez?.count).toBe(2);
    expect(bySection.ecom?.count).toBe(1);
    expect(bySection.ecoma?.count).toBe(1);
    expect(bySection.b2b_unavl?.count).toBe(2);
    expect(bySection.cdnr_unavl?.count).toBe(1);
    expect(bySection.isd_unavl?.count).toBe(1);
    expect(bySection.impg_unavl?.count).toBe(1);
    expect(bySection.itcunavl?.count).toBe(1);
    expect(res.ignoredSections.every((s) => s.reason.length > 0)).toBe(true);
  });
});
