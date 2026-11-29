/**
 * GSTR-3B Reverse Charge Mechanism (RCM) Builder & Consistency Checker (Lane C: Table 3.1(d))
 *
 * Pure, deterministic TypeScript handler using exact integer paise (bigint) arithmetic.
 * Zero floating-point arithmetic.
 */

import { formatINR, toPaise } from '@/lib/money';
import type { SupportedLanguage } from '@/lib/i18n/types';
import type {
  Gstr3bBlockerFlag,
  TaxHeadsPaise,
  TaxLiabilityRowPaise,
} from './types';

export interface RcmInwardBillInput {
  id?: string;
  isRcm: boolean;
  isCreditNote?: boolean;
  docType?: string;
  taxableValuePaise?: number | bigint;
  igstPaise?: number | bigint;
  cgstPaise?: number | bigint;
  sgstPaise?: number | bigint;
  cessPaise?: number | bigint;
  taxableValue?: number | string;
  igst?: number | string;
  cgst?: number | string;
  sgst?: number | string;
  cess?: number | string;
}

const B_0 = BigInt(0);

type TaxHeadKey = keyof TaxHeadsPaise;

const TAX_HEAD_ORDER: ReadonlyArray<{ key: TaxHeadKey; label: string }> = [
  { key: 'igstPaise', label: 'IGST' },
  { key: 'cgstPaise', label: 'CGST' },
  { key: 'sgstPaise', label: 'SGST' },
  { key: 'cessPaise', label: 'Cess' },
];

function resolvePaise(
  paiseVal: number | bigint | undefined,
  rupeeVal: number | string | undefined,
  fieldName: string
): bigint {
  if (paiseVal !== undefined) {
    if (typeof paiseVal === 'bigint') {
      return paiseVal;
    }
    if (!Number.isInteger(paiseVal)) {
      throw new TypeError(`Expected integer paise for ${fieldName}, received ${paiseVal}`);
    }
    return BigInt(paiseVal);
  }
  if (rupeeVal !== undefined) {
    return toPaise(rupeeVal);
  }
  return B_0;
}

function absBigInt(value: bigint): bigint {
  return value < B_0 ? -value : value;
}

/**
 * Computes GSTR-3B Table 3.1(d) (inward supplies liable to reverse charge)
 * from inward bills flagged `isRcm: true`.
 */
export function buildRcmTable31d(
  bills: readonly RcmInwardBillInput[]
): TaxLiabilityRowPaise {
  let taxable = B_0;
  let igst = B_0;
  let cgst = B_0;
  let sgst = B_0;
  let cess = B_0;

  for (const bill of bills) {
    if (!bill.isRcm) {
      continue;
    }

    const rawTaxable = resolvePaise(bill.taxableValuePaise, bill.taxableValue, 'taxableValuePaise');
    const rawIgst = resolvePaise(bill.igstPaise, bill.igst, 'igstPaise');
    const rawCgst = resolvePaise(bill.cgstPaise, bill.cgst, 'cgstPaise');
    const rawSgst = resolvePaise(bill.sgstPaise, bill.sgst, 'sgstPaise');
    const rawCess = resolvePaise(bill.cessPaise, bill.cess, 'cessPaise');

    const isCreditNote = Boolean(bill.isCreditNote || bill.docType === 'credit_note');
    taxable += isCreditNote ? -absBigInt(rawTaxable) : rawTaxable;
    igst += isCreditNote ? -absBigInt(rawIgst) : rawIgst;
    cgst += isCreditNote ? -absBigInt(rawCgst) : rawCgst;
    sgst += isCreditNote ? -absBigInt(rawSgst) : rawSgst;
    cess += isCreditNote ? -absBigInt(rawCess) : rawCess;
  }

  return {
    taxableValuePaise: Number(taxable),
    igstPaise: Number(igst),
    cgstPaise: Number(cgst),
    sgstPaise: Number(sgst),
    cessPaise: Number(cess),
  };
}

interface HeadDiffDetail {
  label: string;
  liabilityPaise: bigint;
  itcPaise: bigint;
}

function formatHeadDetails(details: readonly HeadDiffDetail[]): string {
  return details
    .map(
      (d) =>
        `${d.label} (3.1(d): ${formatINR(d.liabilityPaise)}, 4A(3): ${formatINR(d.itcPaise)})`
    )
    .join(', ');
}

const RCM_MESSAGES: Record<
  SupportedLanguage,
  {
    itcWithoutLiability: (details: string) => string;
    liabilityWithoutItc: (details: string) => string;
  }
> = {
  en: {
    itcWithoutLiability: (details) =>
      `RCM ITC claimed in Table 4(A)(3) exceeds RCM liability declared in Table 3.1(d) for: ${details}. Declare RCM tax liability in 3.1(d) before claiming credit.`,
    liabilityWithoutItc: (details) =>
      `RCM liability declared in Table 3.1(d) exceeds RCM ITC claimed in Table 4(A)(3) for: ${details}. Verify if the unclaimed RCM is ineligible under Section 17(5) or deferred.`,
  },
  hi: {
    itcWithoutLiability: (details) =>
      `तालिका 4(A)(3) में दावा किया गया RCM ITC, तालिका 3.1(d) में घोषित RCM देनदारी से अधिक है: ${details}। क्रेडिट लेने से पहले 3.1(d) में RCM कर देनदारी घोषित करें।`,
    liabilityWithoutItc: (details) =>
      `तालिका 3.1(d) में घोषित RCM देनदारी, तालिका 4(A)(3) में दावा किए गए RCM ITC से अधिक है: ${details}। जांचें कि क्या अदावाकृत RCM धारा 17(5) के तहत अपात्र है।`,
  },
  mr: {
    itcWithoutLiability: (details) =>
      `तक्ता 4(A)(3) मध्ये दावा केलेला RCM ITC तक्ता 3.1(d) मधील घोषित RCM दायित्वापेक्षा जास्त आहे: ${details}. क्रेडिट घेण्यापूर्वी 3.1(d) मध्ये RCM कर दायित्व घोषित करा.`,
    liabilityWithoutItc: (details) =>
      `तक्ता 3.1(d) मध्ये घोषित RCM दायित्व तक्ता 4(A)(3) मधील RCM ITC पेक्षा जास्त आहे: ${details}. दावा न केलेला RCM कलम 17(5) अंतर्गत अपात्र आहे का ते तपासा.`,
  },
};

/**
 * Checks consistency between RCM liability declared in Table 3.1(d) and
 * RCM ITC claimed in Table 4(A)(3) across all four tax heads (IGST, CGST, SGST, Cess).
 *
 * - Blocking (`RCM_ITC_WITHOUT_LIABILITY`): 4(A)(3) > 3.1(d) on any tax head.
 * - Warning (`RCM_LIABILITY_WITHOUT_ITC`): 3.1(d) > 4(A)(3) on any tax head.
 */
export function checkRcmConsistency(
  table31d: TaxHeadsPaise,
  table4A3InwardRcm: TaxHeadsPaise,
  locale: SupportedLanguage = 'en'
): Gstr3bBlockerFlag[] {
  const excessItcDetails: HeadDiffDetail[] = [];
  const excessLiabilityDetails: HeadDiffDetail[] = [];

  for (const { key, label } of TAX_HEAD_ORDER) {
    const liabilityPaise = BigInt(table31d[key]);
    const itcPaise = BigInt(table4A3InwardRcm[key]);

    if (itcPaise > liabilityPaise) {
      excessItcDetails.push({ label, liabilityPaise, itcPaise });
    } else if (liabilityPaise > itcPaise) {
      excessLiabilityDetails.push({ label, liabilityPaise, itcPaise });
    }
  }

  const messages = RCM_MESSAGES[locale] ?? RCM_MESSAGES.en;
  const flags: Gstr3bBlockerFlag[] = [];

  if (excessItcDetails.length > 0) {
    flags.push({
      code: 'RCM_ITC_WITHOUT_LIABILITY',
      severity: 'blocking',
      tableRef: '3.1(d) / 4(A)(3)',
      message: messages.itcWithoutLiability(formatHeadDetails(excessItcDetails)),
      citation: 'Section 9(3)/9(4) & Section 16(2) CGST Act, 2017',
    });
  }

  if (excessLiabilityDetails.length > 0) {
    flags.push({
      code: 'RCM_LIABILITY_WITHOUT_ITC',
      severity: 'warning',
      tableRef: '3.1(d) / 4(A)(3)',
      message: messages.liabilityWithoutItc(formatHeadDetails(excessLiabilityDetails)),
      citation: 'Section 9(3)/9(4) & Section 17(5) CGST Act, 2017',
    });
  }

  return flags;
}
