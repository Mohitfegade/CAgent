import { getGstr3bRulesConfig, zeroTaxHeadsPaise } from './rules';
import type {
  Gstr3bRulesConfig,
  Gstr3bSetoffPlan,
  Gstr3bTable31,
  SetoffAllocationRow,
  TaxHeadsPaise,
} from './types';

const B_0 = BigInt(0);

type TaxHead = 'igst' | 'cgst' | 'sgst' | 'cess';

const TAX_HEADS: readonly TaxHead[] = ['igst', 'cgst', 'sgst', 'cess'] as const;

export interface ComputeItcSetoffPlanInput {
  table31: Gstr3bTable31;
  netItc4C: TaxHeadsPaise;
  openingCreditLedger?: TaxHeadsPaise;
  estimatedInterest?: TaxHeadsPaise;
  estimatedLateFee?: TaxHeadsPaise;
  config?: Gstr3bRulesConfig;
}

function toBigIntPaise(value: number, label: string): bigint {
  if (!Number.isInteger(value)) {
    throw new TypeError(`${label} must be an integer paise value, got ${value}`);
  }
  return BigInt(value);
}

function clampNonNegative(value: bigint): bigint {
  return value < B_0 ? B_0 : value;
}

function readHeadsAsBigInt(
  heads: TaxHeadsPaise,
  label: string
): Record<TaxHead, bigint> {
  return {
    igst: clampNonNegative(toBigIntPaise(heads.igstPaise, `${label}.igstPaise`)),
    cgst: clampNonNegative(toBigIntPaise(heads.cgstPaise, `${label}.cgstPaise`)),
    sgst: clampNonNegative(toBigIntPaise(heads.sgstPaise, `${label}.sgstPaise`)),
    cess: clampNonNegative(toBigIntPaise(heads.cessPaise, `${label}.cessPaise`)),
  };
}

function toTaxHeadsPaise(record: Record<TaxHead, bigint>): TaxHeadsPaise {
  return {
    igstPaise: Number(record.igst),
    cgstPaise: Number(record.cgst),
    sgstPaise: Number(record.sgst),
    cessPaise: Number(record.cess),
  };
}

/**
 * Computes the deterministic GSTR-3B ITC set-off plan and PMT-06 cash payment summary.
 *
 * Statutory rules enforced:
 * - Set-off order is read dynamically from `config.rules.itc_setoff_order` (Section 49(5), 49A, 49B & Rule 88A).
 * - Forward-charge tax liability (Table 3.1(a) + 3.1(b)) can be paid from Electronic Credit Ledger
 *   (opening credit ledger + Table 4(C) net ITC).
 * - Reverse-charge liability (Table 3.1(d) RCM) CANNOT be paid using ITC and must always be paid in cash
 *   per Section 49(4) CGST Act.
 * - CGST <-> SGST cross-utilization is blocked whenever `allow_cgst_sgst_cross_use` is false.
 * - All monetary arithmetic uses exact BigInt integer paise (zero floats).
 */
export function computeItcSetoffPlan(
  input: ComputeItcSetoffPlanInput
): Gstr3bSetoffPlan {
  const cfg = input.config ?? getGstr3bRulesConfig();
  const setoffOrder = cfg.rules.itc_setoff_order;

  const opening = readHeadsAsBigInt(
    input.openingCreditLedger ?? zeroTaxHeadsPaise(),
    'openingCreditLedger'
  );
  const newCredit = readHeadsAsBigInt(input.netItc4C, 'netItc4C');
  const interest = readHeadsAsBigInt(
    input.estimatedInterest ?? zeroTaxHeadsPaise(),
    'estimatedInterest'
  );
  const lateFee = readHeadsAsBigInt(
    input.estimatedLateFee ?? zeroTaxHeadsPaise(),
    'estimatedLateFee'
  );

  // Forward-charge liability = 3.1(a) + 3.1(b)
  const out31a = readHeadsAsBigInt(
    input.table31.outwardTaxable31a,
    'table31.outwardTaxable31a'
  );
  const zero31b = readHeadsAsBigInt(
    input.table31.zeroRated31b,
    'table31.zeroRated31b'
  );
  // Reverse-charge liability = 3.1(d) (must always be paid in cash)
  const rcm31d = readHeadsAsBigInt(
    input.table31.inwardRcm31d,
    'table31.inwardRcm31d'
  );

  const forwardChargeLiability: Record<TaxHead, bigint> = {
    igst: out31a.igst + zero31b.igst,
    cgst: out31a.cgst + zero31b.cgst,
    sgst: out31a.sgst + zero31b.sgst,
    cess: out31a.cess + zero31b.cess,
  };

  const remainingCredit: Record<TaxHead, bigint> = {
    igst: opening.igst + newCredit.igst,
    cgst: opening.cgst + newCredit.cgst,
    sgst: opening.sgst + newCredit.sgst,
    cess: opening.cess + newCredit.cess,
  };

  const remainingFcLiability: Record<TaxHead, bigint> = {
    igst: forwardChargeLiability.igst,
    cgst: forwardChargeLiability.cgst,
    sgst: forwardChargeLiability.sgst,
    cess: forwardChargeLiability.cess,
  };

  const paidVia: Record<TaxHead, Record<TaxHead, bigint>> = {
    igst: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
    cgst: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
    sgst: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
    cess: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
  };

  const utilized: Record<TaxHead, bigint> = {
    igst: B_0,
    cgst: B_0,
    sgst: B_0,
    cess: B_0,
  };

  // Apply set-off steps strictly in the order defined by rules config
  for (const step of setoffOrder.steps) {
    const creditHead = step.credit_head;
    for (const targetHead of step.against_heads) {
      if (
        !setoffOrder.allow_cgst_sgst_cross_use &&
        ((creditHead === 'cgst' && targetHead === 'sgst') ||
          (creditHead === 'sgst' && targetHead === 'cgst'))
      ) {
        continue;
      }

      const avail = remainingCredit[creditHead];
      const liab = remainingFcLiability[targetHead];
      if (avail <= B_0 || liab <= B_0) {
        continue;
      }

      const used = avail < liab ? avail : liab;
      remainingCredit[creditHead] -= used;
      remainingFcLiability[targetHead] -= used;
      paidVia[targetHead][creditHead] += used;
      utilized[creditHead] += used;
    }
  }

  const cashTaxPayable: Record<TaxHead, bigint> = {
    igst: remainingFcLiability.igst + rcm31d.igst,
    cgst: remainingFcLiability.cgst + rcm31d.cgst,
    sgst: remainingFcLiability.sgst + rcm31d.sgst,
    cess: remainingFcLiability.cess + rcm31d.cess,
  };

  const pmt06TotalPayable: Record<TaxHead, bigint> = {
    igst: cashTaxPayable.igst + interest.igst + lateFee.igst,
    cgst: cashTaxPayable.cgst + interest.cgst + lateFee.cgst,
    sgst: cashTaxPayable.sgst + interest.sgst + lateFee.sgst,
    cess: cashTaxPayable.cess + interest.cess + lateFee.cess,
  };

  const allocations: SetoffAllocationRow[] = TAX_HEADS.map((head) => {
    const grossLiability = forwardChargeLiability[head] + rcm31d[head];
    return {
      liabilityHead: head,
      grossLiabilityPaise: Number(grossLiability),
      paidViaIgstCreditPaise: Number(paidVia[head].igst),
      paidViaCgstCreditPaise: Number(paidVia[head].cgst),
      paidViaSgstCreditPaise: Number(paidVia[head].sgst),
      paidViaCessCreditPaise: Number(paidVia[head].cess),
      rcmCashLiabilityPaise: Number(rcm31d[head]),
      cashPayableTaxPaise: Number(cashTaxPayable[head]),
    };
  });

  const totalPmt06Cash =
    pmt06TotalPayable.igst +
    pmt06TotalPayable.cgst +
    pmt06TotalPayable.sgst +
    pmt06TotalPayable.cess;

  return {
    allocations,
    openingCreditPaise: toTaxHeadsPaise(opening),
    utilizedCreditPaise: toTaxHeadsPaise(utilized),
    closingCreditPaise: toTaxHeadsPaise(remainingCredit),
    cashTaxPayablePaise: toTaxHeadsPaise(cashTaxPayable),
    estimatedInterestPaise: toTaxHeadsPaise(interest),
    estimatedLateFeePaise: toTaxHeadsPaise(lateFee),
    pmt06TotalPayablePaise: toTaxHeadsPaise(pmt06TotalPayable),
    totalPmt06CashPaise: Number(totalPmt06Cash),
  };
}
