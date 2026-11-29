/**
 * GSTR-3B Inward ITC Builder (Lane B: Table 4A, 4B, 4C, 4D & ITC at Risk Summary)
 *
 * Pure, deterministic TypeScript builder using exact integer paise (bigint) arithmetic.
 * Strict IMS rule:
 *   ONLY `imsAction === 'accepted'` (or `no_action`/`none` with explicit `isDeemedAccepted: true`)
 *   count as available ITC in Table 4(A).
 *   `pending`, `rejected`, and non-deemed `no_action` items are strictly excluded from 4(A) and 4(C).
 */

import { toPaise } from '@/lib/money';
import { getFallbackRuleParams, type RawRuleParamRow } from '@/lib/rules/lookup';
import type {
  Gstr3bItcAtRiskSummary,
  Gstr3bTable4,
  TaxHeadsPaise,
} from './types';

export type ImsActionInput = 'accepted' | 'pending' | 'rejected' | 'no_action' | 'none';

export type InwardItcCategory =
  | 'import_goods'
  | 'import_services'
  | 'rcm'
  | 'isd'
  | 'all_other'
  | 'rule_38_42_43'
  | 'other_reversal'
  | 'sec_17_5'
  | 'other_ineligible';

export interface InwardBillInput {
  id?: string;
  imsAction?: ImsActionInput;
  isDeemedAccepted?: boolean;
  itcCategory?: InwardItcCategory;
  itcState?: 'eligible' | 'ineligible' | 'blocked' | 'pending';
  isRcm?: boolean;
  isCreditNote?: boolean;
  docType?: string;
  igstPaise?: number | bigint;
  cgstPaise?: number | bigint;
  sgstPaise?: number | bigint;
  cessPaise?: number | bigint;
  igst?: number | string;
  cgst?: number | string;
  sgst?: number | string;
  cess?: number | string;
  rule37Triggered?: boolean;
  rule37aTriggered?: boolean;
  sec16_4Barred?: boolean;
}

export interface InwardBuildResult {
  table4: Gstr3bTable4;
  itcAtRisk: Gstr3bItcAtRiskSummary;
}

interface BigIntTaxHeads {
  igst: bigint;
  cgst: bigint;
  sgst: bigint;
  cess: bigint;
}

const B_0 = BigInt(0);

function createTaxHeadsAccumulator(): BigIntTaxHeads {
  return { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 };
}

function addInto(target: BigIntTaxHeads, heads: BigIntTaxHeads): void {
  target.igst += heads.igst;
  target.cgst += heads.cgst;
  target.sgst += heads.sgst;
  target.cess += heads.cess;
}

function toTaxHeadsPaise(acc: BigIntTaxHeads): TaxHeadsPaise {
  return {
    igstPaise: Number(acc.igst),
    cgstPaise: Number(acc.cgst),
    sgstPaise: Number(acc.sgst),
    cessPaise: Number(acc.cess),
  };
}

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

function resolveItcCategory(bill: InwardBillInput): InwardItcCategory {
  if (bill.itcCategory) {
    return bill.itcCategory;
  }
  if (bill.sec16_4Barred) {
    return 'other_ineligible';
  }
  if (bill.itcState === 'ineligible' || bill.itcState === 'blocked') {
    return 'sec_17_5';
  }
  if (bill.rule37Triggered || bill.rule37aTriggered) {
    return 'other_reversal';
  }
  if (bill.isRcm) {
    return 'rcm';
  }
  return 'all_other';
}

function isReversalCategory(category: InwardItcCategory): boolean {
  return category === 'rule_38_42_43' || category === 'other_reversal';
}

function isIneligibleCategory(category: InwardItcCategory): boolean {
  return category === 'sec_17_5' || category === 'other_ineligible';
}

function findRuleCitation(
  params: readonly RawRuleParamRow[],
  key: string
): string | null {
  const row = params.find((p) => p.key === key);
  if (!row) return null;
  const text = (row.citation || row.source_ref || '').trim();
  return text || null;
}

interface CitationSignals {
  hasAccepted: boolean;
  hasDeemedOrUnactedIms: boolean;
  hasPending: boolean;
  hasRejected: boolean;
  has4B1Reversal: boolean;
  has4B2Reversal: boolean;
  has4D1Sec17_5: boolean;
  has4D2OtherIneligible: boolean;
}

function buildRuleCitations(signals: CitationSignals): string[] {
  const registry = getFallbackRuleParams();
  const citations = new Set<string>();

  // Statutory eligibility & GSTR-2B matching anchors
  if (signals.hasAccepted || signals.hasPending || signals.hasRejected) {
    citations.add('Sec 16(2)');
    citations.add('Rule 36(4)');
  }

  // IMS deemed acceptance & pending cap citations from rules/ims_rules.json
  if (signals.hasDeemedOrUnactedIms || signals.hasPending) {
    citations.add('CGST Rule 60(7)');
    const deemedCitation = findRuleCitation(registry, 'ims_deemed_acceptance_day');
    if (deemedCitation) {
      citations.add(deemedCitation);
    }
  }
  if (signals.hasPending) {
    const pendingCapCitation = findRuleCitation(registry, 'pending_cap_periods');
    if (pendingCapCitation) {
      citations.add(pendingCapCitation);
    }
  }

  // Reversal citations from rules/statutory_deadlines.json + Rule 37A / Rule 38/42/43
  if (signals.has4B1Reversal) {
    citations.add('Rule 38/42/43');
  }
  if (signals.has4B2Reversal) {
    citations.add('Rule 37A');
    const rule37Citation = findRuleCitation(registry, 'rule_37_days');
    if (rule37Citation) {
      citations.add(rule37Citation);
    }
  }

  // Ineligible citations
  if (signals.has4D1Sec17_5) {
    citations.add('Sec 17(5)');
  }
  if (signals.has4D2OtherIneligible) {
    citations.add('Sec 16(4)');
  }

  return Array.from(citations);
}

/**
 * Builds GSTR-3B Table 4 (4A, 4B, 4C, 4D) and `Gstr3bItcAtRiskSummary`
 * from reconciled inward bills and IMS actions.
 *
 * - Only `imsAction === 'accepted'` or `(no_action/none && isDeemedAccepted === true)`
 *   count in Table 4(A).
 * - `pending` and `rejected` items are excluded from 4(A)/4(C) and tracked in `itcAtRisk`.
 * - 4(C) Net ITC = 4(A) total - 4(B) total in exact BigInt paise arithmetic.
 */
export function buildInwardTables(
  bills: readonly InwardBillInput[]
): InwardBuildResult {
  const acc4A1 = createTaxHeadsAccumulator();
  const acc4A2 = createTaxHeadsAccumulator();
  const acc4A3 = createTaxHeadsAccumulator();
  const acc4A4 = createTaxHeadsAccumulator();
  const acc4A5 = createTaxHeadsAccumulator();

  const acc4B1 = createTaxHeadsAccumulator();
  const acc4B2 = createTaxHeadsAccumulator();

  const acc4D1 = createTaxHeadsAccumulator();
  const acc4D2 = createTaxHeadsAccumulator();

  const accPending = createTaxHeadsAccumulator();
  const accRejected = createTaxHeadsAccumulator();
  const accIneligible = createTaxHeadsAccumulator();

  let acceptedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  let hasDeemedOrUnactedIms = false;
  let has4B1Reversal = false;
  let has4B2Reversal = false;
  let has4D1Sec17_5 = false;
  let has4D2OtherIneligible = false;

  for (const bill of bills) {
    const rawIgst = resolvePaise(bill.igstPaise, bill.igst, 'igstPaise');
    const rawCgst = resolvePaise(bill.cgstPaise, bill.cgst, 'cgstPaise');
    const rawSgst = resolvePaise(bill.sgstPaise, bill.sgst, 'sgstPaise');
    const rawCess = resolvePaise(bill.cessPaise, bill.cess, 'cessPaise');

    const isCreditNote = Boolean(bill.isCreditNote || bill.docType === 'credit_note');
    const signedHeads: BigIntTaxHeads = {
      igst: isCreditNote ? -absBigInt(rawIgst) : rawIgst,
      cgst: isCreditNote ? -absBigInt(rawCgst) : rawCgst,
      sgst: isCreditNote ? -absBigInt(rawSgst) : rawSgst,
      cess: isCreditNote ? -absBigInt(rawCess) : rawCess,
    };

    const action: ImsActionInput = bill.imsAction ?? 'no_action';
    const isUnacted = action === 'no_action' || action === 'none';
    const isDeemedAccepted = isUnacted && Boolean(bill.isDeemedAccepted);
    const isAccepted = action === 'accepted' || isDeemedAccepted;

    if (isUnacted) {
      hasDeemedOrUnactedIms = true;
    }

    const category = resolveItcCategory(bill);

    // 1. Pending / Rejected IMS items are always excluded from 4A/4C
    if (action === 'pending') {
      pendingCount += 1;
      addInto(accPending, signedHeads);
      continue;
    }

    if (action === 'rejected') {
      rejectedCount += 1;
      addInto(accRejected, signedHeads);
      continue;
    }

    // 2. Reversals (4B): books/statutory reversals apply unless rejected/pending
    if (isReversalCategory(category)) {
      if (category === 'rule_38_42_43') {
        has4B1Reversal = true;
        addInto(acc4B1, signedHeads);
      } else {
        has4B2Reversal = true;
        addInto(acc4B2, signedHeads);
      }
      continue;
    }

    // 3. Ineligible ITC (4D): Sec 17(5) / Sec 16(4) / others
    if (isIneligibleCategory(category)) {
      if (!isAccepted && bill.imsAction !== undefined) {
        // Explicit no_action without deemed acceptance is excluded from Table 4
        continue;
      }
      if (category === 'sec_17_5') {
        has4D1Sec17_5 = true;
        addInto(acc4D1, signedHeads);
      } else {
        has4D2OtherIneligible = true;
        addInto(acc4D2, signedHeads);
      }
      addInto(accIneligible, signedHeads);
      continue;
    }

    // 4. Available ITC (4A): strict IMS rule — ONLY accepted or deemed-accepted
    if (!isAccepted) {
      continue;
    }

    acceptedCount += 1;
    switch (category) {
      case 'import_goods':
        addInto(acc4A1, signedHeads);
        break;
      case 'import_services':
        addInto(acc4A2, signedHeads);
        break;
      case 'rcm':
        addInto(acc4A3, signedHeads);
        break;
      case 'isd':
        addInto(acc4A4, signedHeads);
        break;
      case 'all_other':
      default:
        addInto(acc4A5, signedHeads);
        break;
    }
  }

  // Compute 4A total, 4B total, and 4C = 4A - 4B in exact BigInt arithmetic
  const total4A: BigIntTaxHeads = {
    igst: acc4A1.igst + acc4A2.igst + acc4A3.igst + acc4A4.igst + acc4A5.igst,
    cgst: acc4A1.cgst + acc4A2.cgst + acc4A3.cgst + acc4A4.cgst + acc4A5.cgst,
    sgst: acc4A1.sgst + acc4A2.sgst + acc4A3.sgst + acc4A4.sgst + acc4A5.sgst,
    cess: acc4A1.cess + acc4A2.cess + acc4A3.cess + acc4A4.cess + acc4A5.cess,
  };

  const total4B: BigIntTaxHeads = {
    igst: acc4B1.igst + acc4B2.igst,
    cgst: acc4B1.cgst + acc4B2.cgst,
    sgst: acc4B1.sgst + acc4B2.sgst,
    cess: acc4B1.cess + acc4B2.cess,
  };

  const net4C: BigIntTaxHeads = {
    igst: total4A.igst - total4B.igst,
    cgst: total4A.cgst - total4B.cgst,
    sgst: total4A.sgst - total4B.sgst,
    cess: total4A.cess - total4B.cess,
  };

  const ruleCitations = buildRuleCitations({
    hasAccepted: acceptedCount > 0,
    hasDeemedOrUnactedIms,
    hasPending: pendingCount > 0,
    hasRejected: rejectedCount > 0,
    has4B1Reversal,
    has4B2Reversal,
    has4D1Sec17_5,
    has4D2OtherIneligible,
  });

  return {
    table4: {
      itc4A1ImportGoods: toTaxHeadsPaise(acc4A1),
      itc4A2ImportServices: toTaxHeadsPaise(acc4A2),
      itc4A3InwardRcm: toTaxHeadsPaise(acc4A3),
      itc4A4Isd: toTaxHeadsPaise(acc4A4),
      itc4A5AllOther: toTaxHeadsPaise(acc4A5),
      itc4B1Rule38_42_43: toTaxHeadsPaise(acc4B1),
      itc4B2Others: toTaxHeadsPaise(acc4B2),
      itc4CNet: toTaxHeadsPaise(net4C),
      itc4D1Sec17_5: toTaxHeadsPaise(acc4D1),
      itc4D2Others: toTaxHeadsPaise(acc4D2),
    },
    itcAtRisk: {
      acceptedCount,
      pendingCount,
      rejectedCount,
      pendingItcPaise: toTaxHeadsPaise(accPending),
      rejectedItcPaise: toTaxHeadsPaise(accRejected),
      ineligibleItcPaise: toTaxHeadsPaise(accIneligible),
      ruleCitations,
    },
  };
}
