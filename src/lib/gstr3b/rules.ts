import rawGstr3bRules from '@/lib/rules/gstr3b.json';
import {
  Gstr3bRulesConfigSchema,
  type Gstr3bRulesConfig,
  type TaxHeadsPaise,
  type TaxLiabilityRowPaise,
} from './types';

let cachedGstr3bRules: Gstr3bRulesConfig | null = null;

/**
 * Loads and validates the GSTR-3B statutory rules & lock configuration from src/lib/rules/gstr3b.json.
 * Never hardcode set-off orders, interest rates, late-fee slabs, or lock flags in code.
 */
export function getGstr3bRulesConfig(): Gstr3bRulesConfig {
  if (!cachedGstr3bRules) {
    cachedGstr3bRules = Gstr3bRulesConfigSchema.parse(rawGstr3bRules);
  }
  return cachedGstr3bRules;
}

export function zeroTaxHeadsPaise(): TaxHeadsPaise {
  return { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 };
}

export function zeroTaxLiabilityRowPaise(): TaxLiabilityRowPaise {
  return { taxableValuePaise: 0, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 };
}

export function addTaxHeadsPaise(a: TaxHeadsPaise, b: TaxHeadsPaise): TaxHeadsPaise {
  return {
    igstPaise: Number(BigInt(a.igstPaise) + BigInt(b.igstPaise)),
    cgstPaise: Number(BigInt(a.cgstPaise) + BigInt(b.cgstPaise)),
    sgstPaise: Number(BigInt(a.sgstPaise) + BigInt(b.sgstPaise)),
    cessPaise: Number(BigInt(a.cessPaise) + BigInt(b.cessPaise)),
  };
}

export function sumTaxHeadsPaise(h: TaxHeadsPaise): number {
  return Number(
    BigInt(h.igstPaise) + BigInt(h.cgstPaise) + BigInt(h.sgstPaise) + BigInt(h.cessPaise)
  );
}
