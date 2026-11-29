/**
 * GSTR-3B Outward Supplies Builder (Lane A: Tables 3.1(a), 3.1(b), 3.1(c), 3.1(e) & Table 3.2)
 *
 * Pure, deterministic TypeScript builder using exact integer paise (bigint) arithmetic.
 * Zero floating-point arithmetic.
 * Table 3.1(d) (inward RCM) is intentionally left zeroed for Lane C (rcm.ts).
 */

import { toPaise } from '@/lib/money';
import { getStateName } from '@/lib/gst/state-codes';
import type { SalesDocType } from '@/lib/sales/import-csv';
import { zeroTaxLiabilityRowPaise } from './rules';
import type {
  Gstr3bTable31,
  Gstr3bTable32Row,
  TaxLiabilityRowPaise,
} from './types';

export type OutwardSupplyCategory = 'taxable' | 'zero_rated' | 'nil_exempt' | 'non_gst';
export type OutwardBuyerType = 'b2b' | 'unregistered' | 'composition' | 'uin';

export interface OutwardSalesInput {
  docType?: SalesDocType | string;
  supplyCategory?: OutwardSupplyCategory;
  buyerType?: OutwardBuyerType;
  buyerGstin?: string | null;
  placeOfSupply: string;
  taxableValuePaise?: number | bigint;
  cgstPaise?: number | bigint;
  sgstPaise?: number | bigint;
  igstPaise?: number | bigint;
  cessPaise?: number | bigint;
  taxableValue?: number | string;
  cgst?: number | string;
  sgst?: number | string;
  igst?: number | string;
  cess?: number | string;
  status?: string;
}

export interface OutwardBuildResult {
  table31: Gstr3bTable31;
  table32: Gstr3bTable32Row[];
}

interface BigIntLiabilityAccumulator {
  taxable: bigint;
  igst: bigint;
  cgst: bigint;
  sgst: bigint;
  cess: bigint;
}

interface BigIntTable32Accumulator {
  unregisteredTaxable: bigint;
  unregisteredIgst: bigint;
  compositionTaxable: bigint;
  compositionIgst: bigint;
  uinTaxable: bigint;
  uinIgst: bigint;
}

const B_0 = BigInt(0);

function createLiabilityAccumulator(): BigIntLiabilityAccumulator {
  return { taxable: B_0, igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 };
}

function createTable32Accumulator(): BigIntTable32Accumulator {
  return {
    unregisteredTaxable: B_0,
    unregisteredIgst: B_0,
    compositionTaxable: B_0,
    compositionIgst: B_0,
    uinTaxable: B_0,
    uinIgst: B_0,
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

function normalizeStateCode(code: string): string {
  const trimmed = (code || '').trim();
  if (trimmed.length === 1) {
    return trimmed.padStart(2, '0');
  }
  return trimmed;
}

function classifySupplyCategory(
  row: OutwardSalesInput,
  taxSumPaise: bigint
): OutwardSupplyCategory {
  if (row.supplyCategory) {
    return row.supplyCategory;
  }
  if (row.docType === 'bill_of_supply' && taxSumPaise === B_0) {
    return 'nil_exempt';
  }
  return 'taxable';
}

function resolveTable32BuyerBucket(
  row: OutwardSalesInput
): 'unregistered' | 'composition' | 'uin' | null {
  if (row.buyerType === 'composition') {
    return 'composition';
  }
  if (row.buyerType === 'uin') {
    return 'uin';
  }
  if (row.buyerType === 'unregistered') {
    return 'unregistered';
  }
  if (row.buyerType === 'b2b') {
    return null;
  }
  const hasGstin = Boolean(row.buyerGstin && row.buyerGstin.trim().length > 0);
  return hasGstin ? null : 'unregistered';
}

function toTaxLiabilityRowPaise(acc: BigIntLiabilityAccumulator): TaxLiabilityRowPaise {
  return {
    taxableValuePaise: Number(acc.taxable),
    igstPaise: Number(acc.igst),
    cgstPaise: Number(acc.cgst),
    sgstPaise: Number(acc.sgst),
    cessPaise: Number(acc.cess),
  };
}

/**
 * Builds GSTR-3B Table 3.1 (a, b, c, e) and Table 3.2 from outward sales invoices.
 *
 * - Credit notes (`docType === 'credit_note'`) subtract from outward supplies.
 * - Debit notes (`docType === 'debit_note'`) and regular invoices add to outward supplies.
 * - Table 3.1(d) (inward RCM) is zeroed and populated separately by Lane C (`rcm.ts`).
 * - Table 3.2 captures inter-state taxable supplies (`placeOfSupply !== supplierStateCode`)
 *   to unregistered/B2C, composition, and UIN recipients, grouped by `placeOfSupply`.
 */
export function buildOutwardTables(
  invoices: readonly OutwardSalesInput[],
  supplierStateCode: string
): OutwardBuildResult {
  const normalizedSupplierState = normalizeStateCode(supplierStateCode);

  const acc31a = createLiabilityAccumulator();
  const acc31b = createLiabilityAccumulator();
  const acc31c = createLiabilityAccumulator();
  const acc31e = createLiabilityAccumulator();

  const table32ByPos = new Map<string, BigIntTable32Accumulator>();

  for (const inv of invoices) {
    const rawTaxable = resolvePaise(inv.taxableValuePaise, inv.taxableValue, 'taxableValuePaise');
    const rawCgst = resolvePaise(inv.cgstPaise, inv.cgst, 'cgstPaise');
    const rawSgst = resolvePaise(inv.sgstPaise, inv.sgst, 'sgstPaise');
    const rawIgst = resolvePaise(inv.igstPaise, inv.igst, 'igstPaise');
    const rawCess = resolvePaise(inv.cessPaise, inv.cess, 'cessPaise');

    const isCreditNote = inv.docType === 'credit_note';
    const taxable = isCreditNote ? -absBigInt(rawTaxable) : rawTaxable;
    const cgst = isCreditNote ? -absBigInt(rawCgst) : rawCgst;
    const sgst = isCreditNote ? -absBigInt(rawSgst) : rawSgst;
    const igst = isCreditNote ? -absBigInt(rawIgst) : rawIgst;
    const cess = isCreditNote ? -absBigInt(rawCess) : rawCess;

    const taxMagnitudeSum =
      absBigInt(rawCgst) + absBigInt(rawSgst) + absBigInt(rawIgst) + absBigInt(rawCess);
    const category = classifySupplyCategory(inv, taxMagnitudeSum);

    const target =
      category === 'taxable'
        ? acc31a
        : category === 'zero_rated'
          ? acc31b
          : category === 'nil_exempt'
            ? acc31c
            : acc31e;

    target.taxable += taxable;
    target.igst += igst;
    target.cgst += cgst;
    target.sgst += sgst;
    target.cess += cess;

    // Table 3.2: Inter-state supplies out of 3.1(a) to unregistered, composition, or UIN buyers
    if (category === 'taxable') {
      const pos = normalizeStateCode(inv.placeOfSupply);
      if (pos && pos !== normalizedSupplierState) {
        const buyerBucket = resolveTable32BuyerBucket(inv);
        if (buyerBucket) {
          let rowAcc = table32ByPos.get(pos);
          if (!rowAcc) {
            rowAcc = createTable32Accumulator();
            table32ByPos.set(pos, rowAcc);
          }

          if (buyerBucket === 'unregistered') {
            rowAcc.unregisteredTaxable += taxable;
            rowAcc.unregisteredIgst += igst;
          } else if (buyerBucket === 'composition') {
            rowAcc.compositionTaxable += taxable;
            rowAcc.compositionIgst += igst;
          } else {
            rowAcc.uinTaxable += taxable;
            rowAcc.uinIgst += igst;
          }
        }
      }
    }
  }

  const table32: Gstr3bTable32Row[] = Array.from(table32ByPos.entries())
    .sort(([posA], [posB]) => posA.localeCompare(posB))
    .map(([pos, acc]) => ({
      placeOfSupply: pos,
      placeOfSupplyName: getStateName(pos) ?? pos,
      unregisteredTaxablePaise: Number(acc.unregisteredTaxable),
      unregisteredIgstPaise: Number(acc.unregisteredIgst),
      compositionTaxablePaise: Number(acc.compositionTaxable),
      compositionIgstPaise: Number(acc.compositionIgst),
      uinTaxablePaise: Number(acc.uinTaxable),
      uinIgstPaise: Number(acc.uinIgst),
    }));

  return {
    table31: {
      outwardTaxable31a: toTaxLiabilityRowPaise(acc31a),
      zeroRated31b: toTaxLiabilityRowPaise(acc31b),
      nilExempt31c: toTaxLiabilityRowPaise(acc31c),
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
      nonGst31e: toTaxLiabilityRowPaise(acc31e),
    },
    table32,
  };
}
