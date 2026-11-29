/**
 * Deterministic Cell-by-Cell GSTR-3B Computed vs. Portal Diff Engine
 *
 * Rules:
 * - Zero tolerance: even a 1 paise difference produces a Gstr3bDiffRow.
 * - Integer paise arithmetic ONLY (BigInt for delta computation; ZERO floats).
 * - Deterministic rule-based classification & explanation codes (NO LLM).
 */

import { formatINR } from '@/lib/money';
import type {
  Gstr3bComputedSummary,
  Gstr3bDiffCategory,
  Gstr3bDiffRow,
  Gstr3bPortalSummary,
  Gstr3bTable31,
  Gstr3bTable32Row,
  Gstr3bTable4,
  TaxHeadsPaise,
  TaxLiabilityRowPaise,
} from './types';

// =============================================================================
// 1. Constants & Input/Output Types
// =============================================================================

const ROUNDING_THRESHOLD_PAISE = BigInt(200); // Rs 2.00 = 200 paise

export interface Gstr3bDiffContext {
  /** True when outward sales include prior-period / period-shifted invoices or amendments */
  hasPeriodShiftSales?: boolean;
  /** True when inward ITC includes period-shifted invoices across GSTR-2B months */
  hasPeriodShiftItc?: boolean;
  /** Number of inward invoices with IMS Pending or Rejected action (defaults to itcAtRisk counts) */
  pendingOrRejectedCount?: number;
}

export interface CompareComputedVsPortalInput {
  runId: string;
  computed: Gstr3bComputedSummary;
  portal: Gstr3bPortalSummary;
  context?: Gstr3bDiffContext;
}

export interface Gstr3bDiffComparisonResult {
  diffs: Gstr3bDiffRow[];
  hasUnresolvedDiffs: boolean;
  totalDiffCount: number;
  byCategory: Record<Gstr3bDiffCategory, number>;
}

type Table31SectionKey =
  | '3.1(a)'
  | '3.1(b)'
  | '3.1(c)'
  | '3.1(d)'
  | '3.1(e)';

type Table4SectionKey =
  | '4A(1)'
  | '4A(2)'
  | '4A(3)'
  | '4A(4)'
  | '4A(5)'
  | '4B(1)'
  | '4B(2)'
  | '4C'
  | '4D(1)'
  | '4D(2)';

type SectionKey = Table31SectionKey | Table4SectionKey | '3.2';

interface ClassificationOutput {
  category: Gstr3bDiffCategory;
  explanationCode: string;
  explanationDetail: string;
}

// =============================================================================
// 2. Deterministic Classifier (Zero AI)
// =============================================================================

function classifyCellDiff(params: {
  section: SectionKey;
  tableRef: string;
  ourPaise: number;
  portalPaise: number;
  deltaBig: bigint;
  hasPeriodShiftSales: boolean;
  hasPeriodShiftItc: boolean;
  pendingOrRejectedCount: number;
}): ClassificationOutput {
  const {
    section,
    tableRef,
    ourPaise,
    portalPaise,
    deltaBig,
    hasPeriodShiftSales,
    hasPeriodShiftItc,
    pendingOrRejectedCount,
  } = params;

  const absDeltaBig = deltaBig < BigInt(0) ? -deltaBig : deltaBig;
  const ourFmt = formatINR(BigInt(ourPaise));
  const portalFmt = formatINR(BigInt(portalPaise));
  const deltaFmt = formatINR(deltaBig);

  // 1. Rounding tolerance band (<= Rs 2.00 / 200 paise)
  if (absDeltaBig <= ROUNDING_THRESHOLD_PAISE) {
    return {
      category: 'rounding',
      explanationCode: 'ROUNDING_DIFF_UNDER_2_RS',
      explanationDetail: `${tableRef}: Difference of ${deltaFmt} (books ${ourFmt} vs portal ${portalFmt}) is within ₹2.00 rounding variance.`,
    };
  }

  // 2. Reverse charge (RCM) mismatch: Table 3.1(d) or Table 4A(3)
  if (section === '3.1(d)' || section === '4A(3)') {
    return {
      category: 'rcm_mismatch',
      explanationCode: 'RCM_REGISTER_VS_PORTAL_DIFF',
      explanationDetail: `${tableRef}: RCM register total (${ourFmt}) differs from portal auto-populated ${section} (${portalFmt}) by ${deltaFmt}. Verify RCM liability vs 2B/IMS RCM ITC.`,
    };
  }

  // 3. Outward supply & POS tables: Table 3.1(a)/(b)/(c)/(e) or Table 3.2
  if (
    section === '3.1(a)' ||
    section === '3.1(b)' ||
    section === '3.1(c)' ||
    section === '3.1(e)' ||
    section === '3.2'
  ) {
    if (hasPeriodShiftSales) {
      return {
        category: 'period_shift',
        explanationCode: 'OUTWARD_PERIOD_SHIFT_DIFF',
        explanationDetail: `${tableRef}: Outward supply mismatch of ${deltaFmt} (books ${ourFmt} vs portal ${portalFmt}) attributed to prior-period or amended outward invoices.`,
      };
    }
    return {
      category: 'missing_in_gstr1',
      explanationCode: 'OUTWARD_GSTR1_SYNC_DIFF',
      explanationDetail: `${tableRef}: Outward supply value in books (${ourFmt}) differs from GSTR-1 auto-populated portal value (${portalFmt}) by ${deltaFmt}. File GSTR-1A or reconcile outward invoices.`,
    };
  }

  // 4. Table 4A(5) / 4C (and reversal/ineligible rows 4B/4D) -> IMS action or period shift
  if (
    section === '4A(5)' ||
    section === '4C' ||
    section === '4B(1)' ||
    section === '4B(2)' ||
    section === '4D(1)' ||
    section === '4D(2)'
  ) {
    if (pendingOrRejectedCount > 0) {
      return {
        category: 'ims_action_differs',
        explanationCode: 'IMS_PENDING_OR_REJECTED_DIFF',
        explanationDetail: `${tableRef}: ITC difference of ${deltaFmt} (computed ${ourFmt} vs portal ${portalFmt}) with ${pendingOrRejectedCount} Pending/Rejected IMS invoice(s).`,
      };
    }
    if (hasPeriodShiftItc) {
      return {
        category: 'period_shift',
        explanationCode: 'ITC_PERIOD_SHIFT_DIFF',
        explanationDetail: `${tableRef}: ITC difference of ${deltaFmt} (computed ${ourFmt} vs portal ${portalFmt}) due to period-shifted inward invoices across GSTR-2B cycles.`,
      };
    }
    return {
      category: 'unknown',
      explanationCode: 'ITC_PORTAL_UNEXPLAINED_DIFF',
      explanationDetail: `${tableRef}: ITC difference of ${deltaFmt} (computed ${ourFmt} vs portal ${portalFmt}) requires manual verification against GSTR-2B / IMS.`,
    };
  }

  // 5. Remaining Table 4 rows: 4A(1) Import Goods, 4A(2) Import Services, 4A(4) ISD
  if (hasPeriodShiftItc) {
    return {
      category: 'period_shift',
      explanationCode: 'ITC_PERIOD_SHIFT_DIFF',
      explanationDetail: `${tableRef}: ITC difference of ${deltaFmt} (computed ${ourFmt} vs portal ${portalFmt}) due to period-shifted inward entries.`,
    };
  }

  return {
    category: 'unknown',
    explanationCode: 'ITC_PORTAL_UNEXPLAINED_DIFF',
    explanationDetail: `${tableRef}: Computed value (${ourFmt}) differs from portal (${portalFmt}) by ${deltaFmt}.`,
  };
}

// =============================================================================
// 3. Cell Comparison Builders
// =============================================================================

const TAX_LIABILITY_FIELDS: ReadonlyArray<{
  prop: keyof TaxLiabilityRowPaise;
  label: string;
}> = [
  { prop: 'taxableValuePaise', label: 'taxable' },
  { prop: 'igstPaise', label: 'igst' },
  { prop: 'cgstPaise', label: 'cgst' },
  { prop: 'sgstPaise', label: 'sgst' },
  { prop: 'cessPaise', label: 'cess' },
];

const TAX_HEAD_FIELDS: ReadonlyArray<{
  prop: keyof TaxHeadsPaise;
  label: string;
}> = [
  { prop: 'igstPaise', label: 'igst' },
  { prop: 'cgstPaise', label: 'cgst' },
  { prop: 'sgstPaise', label: 'sgst' },
  { prop: 'cessPaise', label: 'cess' },
];

const TABLE31_SECTIONS: ReadonlyArray<{
  section: Table31SectionKey;
  prop: keyof Gstr3bTable31;
}> = [
  { section: '3.1(a)', prop: 'outwardTaxable31a' },
  { section: '3.1(b)', prop: 'zeroRated31b' },
  { section: '3.1(c)', prop: 'nilExempt31c' },
  { section: '3.1(d)', prop: 'inwardRcm31d' },
  { section: '3.1(e)', prop: 'nonGst31e' },
];

const TABLE4_SECTIONS: ReadonlyArray<{
  section: Table4SectionKey;
  prop: keyof Gstr3bTable4;
}> = [
  { section: '4A(1)', prop: 'itc4A1ImportGoods' },
  { section: '4A(2)', prop: 'itc4A2ImportServices' },
  { section: '4A(3)', prop: 'itc4A3InwardRcm' },
  { section: '4A(4)', prop: 'itc4A4Isd' },
  { section: '4A(5)', prop: 'itc4A5AllOther' },
  { section: '4B(1)', prop: 'itc4B1Rule38_42_43' },
  { section: '4B(2)', prop: 'itc4B2Others' },
  { section: '4C', prop: 'itc4CNet' },
  { section: '4D(1)', prop: 'itc4D1Sec17_5' },
  { section: '4D(2)', prop: 'itc4D2Others' },
];

const TABLE32_FIELDS: ReadonlyArray<{
  prop:
    | 'unregisteredTaxablePaise'
    | 'unregisteredIgstPaise'
    | 'compositionTaxablePaise'
    | 'compositionIgstPaise'
    | 'uinTaxablePaise'
    | 'uinIgstPaise';
  label: string;
}> = [
  { prop: 'unregisteredTaxablePaise', label: 'unreg_taxable' },
  { prop: 'unregisteredIgstPaise', label: 'unreg_igst' },
  { prop: 'compositionTaxablePaise', label: 'comp_taxable' },
  { prop: 'compositionIgstPaise', label: 'comp_igst' },
  { prop: 'uinTaxablePaise', label: 'uin_taxable' },
  { prop: 'uinIgstPaise', label: 'uin_igst' },
];

function aggregateTable32ByPos(
  rows: Gstr3bTable32Row[]
): Map<string, Gstr3bTable32Row> {
  const map = new Map<string, Gstr3bTable32Row>();
  for (const row of rows) {
    const existing = map.get(row.placeOfSupply);
    if (!existing) {
      map.set(row.placeOfSupply, { ...row });
    } else {
      map.set(row.placeOfSupply, {
        placeOfSupply: row.placeOfSupply,
        placeOfSupplyName: existing.placeOfSupplyName || row.placeOfSupplyName,
        unregisteredTaxablePaise: Number(
          BigInt(existing.unregisteredTaxablePaise) +
            BigInt(row.unregisteredTaxablePaise)
        ),
        unregisteredIgstPaise: Number(
          BigInt(existing.unregisteredIgstPaise) +
            BigInt(row.unregisteredIgstPaise)
        ),
        compositionTaxablePaise: Number(
          BigInt(existing.compositionTaxablePaise) +
            BigInt(row.compositionTaxablePaise)
        ),
        compositionIgstPaise: Number(
          BigInt(existing.compositionIgstPaise) +
            BigInt(row.compositionIgstPaise)
        ),
        uinTaxablePaise: Number(
          BigInt(existing.uinTaxablePaise) + BigInt(row.uinTaxablePaise)
        ),
        uinIgstPaise: Number(
          BigInt(existing.uinIgstPaise) + BigInt(row.uinIgstPaise)
        ),
      });
    }
  }
  return map;
}

// =============================================================================
// 4. Main Comparison Entrypoint
// =============================================================================

/**
 * Compares computed GSTR-3B summary against imported portal summary cell by cell
 * in exact integer paise (zero tolerance) and deterministically classifies each diff.
 */
export function compareComputedVsPortal(
  input: CompareComputedVsPortalInput
): Gstr3bDiffComparisonResult {
  const { runId, computed, portal, context } = input;

  const hasPeriodShiftSales = context?.hasPeriodShiftSales ?? false;
  const hasPeriodShiftItc = context?.hasPeriodShiftItc ?? false;
  const pendingOrRejectedCount =
    context?.pendingOrRejectedCount ??
    computed.itcAtRisk.pendingCount + computed.itcAtRisk.rejectedCount;

  const diffs: Gstr3bDiffRow[] = [];
  const byCategory: Record<Gstr3bDiffCategory, number> = {
    missing_in_gstr1: 0,
    ims_action_differs: 0,
    period_shift: 0,
    rounding: 0,
    rcm_mismatch: 0,
    unknown: 0,
  };

  const pushIfDiff = (
    section: SectionKey,
    tableRef: string,
    ourPaise: number,
    portalPaise: number
  ) => {
    const deltaBig = BigInt(ourPaise) - BigInt(portalPaise);
    if (deltaBig === BigInt(0)) {
      return;
    }

    const classification = classifyCellDiff({
      section,
      tableRef,
      ourPaise,
      portalPaise,
      deltaBig,
      hasPeriodShiftSales,
      hasPeriodShiftItc,
      pendingOrRejectedCount,
    });

    byCategory[classification.category] += 1;

    diffs.push({
      id: `${runId}:${tableRef}`,
      runId,
      tableRef,
      ourPaise,
      portalPaise,
      deltaPaise: Number(deltaBig),
      category: classification.category,
      explanationCode: classification.explanationCode,
      explanationDetail: classification.explanationDetail,
      resolved: false,
      resolutionNote: null,
    });
  };

  // 1. Table 3.1(a)-(e)
  for (const { section, prop } of TABLE31_SECTIONS) {
    const ourRow = computed.table31[prop];
    const portalRow = portal.table31[prop];
    for (const field of TAX_LIABILITY_FIELDS) {
      pushIfDiff(
        section,
        `${section}.${field.label}`,
        ourRow[field.prop],
        portalRow[field.prop]
      );
    }
  }

  // 2. Table 3.2 POS totals (if present in either computed or portal)
  if (computed.table32.length > 0 || portal.table32.length > 0) {
    const ourPosMap = aggregateTable32ByPos(computed.table32);
    const portalPosMap = aggregateTable32ByPos(portal.table32);
    const allPosCodes = Array.from(
      new Set([...ourPosMap.keys(), ...portalPosMap.keys()])
    ).sort((a, b) => a.localeCompare(b));

    for (const pos of allPosCodes) {
      const ourPos = ourPosMap.get(pos);
      const portalPos = portalPosMap.get(pos);
      for (const field of TABLE32_FIELDS) {
        pushIfDiff(
          '3.2',
          `3.2.${pos}.${field.label}`,
          ourPos ? ourPos[field.prop] : 0,
          portalPos ? portalPos[field.prop] : 0
        );
      }
    }
  }

  // 3. Table 4A(1)-(5), 4B(1)-(2), 4C Net, 4D(1)-(2)
  for (const { section, prop } of TABLE4_SECTIONS) {
    const ourHeads = computed.table4[prop];
    const portalHeads = portal.table4[prop];
    for (const field of TAX_HEAD_FIELDS) {
      pushIfDiff(
        section,
        `${section}.${field.label}`,
        ourHeads[field.prop],
        portalHeads[field.prop]
      );
    }
  }

  return {
    diffs,
    hasUnresolvedDiffs: diffs.some((d) => !d.resolved),
    totalDiffCount: diffs.length,
    byCategory,
  };
}
