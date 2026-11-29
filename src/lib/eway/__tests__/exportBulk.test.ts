import { describe, it, expect } from 'vitest';
import { generateFakeGstin } from '@/lib/gst/gstin';
import { buildBulkEwayJson, formatIsoToDdmmyyyy } from '../exportBulk';
import { getEwayRulesConfig } from '../rules';
import { EwayBulkJsonPayloadSchema, type EwayPartA, type EwayPartB } from '../types';

function makeSamplePartA(): EwayPartA {
  const fromGstin = generateFakeGstin('27');
  const toGstin = generateFakeGstin('29');
  return {
    userGstin: fromGstin,
    supplyType: 'O',
    subSupplyType: 1,
    subSupplyDesc: '',
    docType: 'INV',
    docNo: 'INV/2026/042',
    docDate: '2026-11-15',
    transType: 1,
    fromGstin,
    fromTrdName: 'Pune Precision Ltd',
    fromAddr1: 'Plot 42, Bhosari MIDC',
    fromAddr2: 'Sector 7',
    fromPlace: 'Pune',
    fromPincode: 411026,
    fromStateCode: 27,
    actualFromStateCode: 27,
    toGstin,
    toTrdName: 'Bengaluru Systems Pvt Ltd',
    toAddr1: '100ft Road, Indiranagar',
    toAddr2: '',
    toPlace: 'Bengaluru',
    toPincode: 560038,
    toStateCode: 29,
    actualToStateCode: 29,
    totalValuePaise: 12345678, // ₹123,456.78
    cgstValuePaise: 0,
    sgstValuePaise: 0,
    igstValuePaise: 2222222, // ₹22,222.22
    cessValuePaise: 0,
    totNonAdvolValPaise: 0,
    othValuePaise: 0,
    totInvValuePaise: 14567900, // ₹145,679.00
    mainHsnCode: '84713010',
    itemList: [
      {
        itemNo: 1,
        productName: 'Industrial Controller',
        productDesc: 'Industrial Controller Unit',
        hsnCode: '84713010',
        quantity: 2,
        qtyUnit: 'NOS',
        taxableAmountPaise: 12345678,
        cgstRate: 0,
        sgstRate: 0,
        igstRate: 18,
        cessRate: 0,
        cessNonAdvolPaise: 0,
      },
    ],
  };
}

function makeSamplePartB(): EwayPartB {
  return {
    transMode: 1,
    transDistanceKm: 840,
    transporterName: 'Deccan Logistics',
    transporterId: generateFakeGstin('27'),
    transDocNo: 'LR-10293',
    transDocDate: '2026-11-15',
    vehicleNo: 'mh-12-ab-9988',
    vehicleType: 'R',
  };
}

describe('exportBulk: buildBulkEwayJson', () => {
  it('formats ISO YYYY-MM-DD dates to DD/MM/YYYY and preserves empty string', () => {
    expect(formatIsoToDdmmyyyy('2026-11-15')).toBe('15/11/2026');
    expect(formatIsoToDdmmyyyy('')).toBe('');
  });

  it('builds NIC bulk JSON conforming to EwayBulkJsonPayloadSchema with version from eway.json', () => {
    const cfg = getEwayRulesConfig();
    const partA = makeSamplePartA();
    const partB = makeSamplePartB();

    const payload = buildBulkEwayJson([{ partA, partB }]);

    // Schema conformance
    const parsed = EwayBulkJsonPayloadSchema.safeParse(payload);
    expect(parsed.success).toBe(true);

    // Version comes from config (1.0.1118)
    expect(payload.version).toBe(cfg.rules.bulk_json_schema.version);
    expect(payload.version).toBe('1.0.1118');

    expect(payload.billLists).toHaveLength(1);
    const bill = payload.billLists[0];

    // Date formatting
    expect(bill.docDate).toBe('15/11/2026');
    expect(bill.transDocDate).toBe('15/11/2026');

    // Paise -> Rupees conversion at boundary
    expect(bill.totalValue).toBe(123456.78);
    expect(bill.igstValue).toBe(22222.22);
    expect(bill.totInvValue).toBe(145679);
    expect(bill.itemList[0].taxableAmount).toBe(123456.78);

    // Vehicle normalization & NIC field names
    expect(bill.vehicleNo).toBe('MH12AB9988');
    expect(bill.transDistance).toBe(840);
    expect(bill.TotNonAdvolVal).toBe(0);
    expect(bill.OthValue).toBe(0);
  });
});
