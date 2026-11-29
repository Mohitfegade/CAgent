/**
 * Versioned GSTR-3B Auto-Populated Portal JSON Import Adapter
 *
 * IMPORTANT — UNCONFIRMED PORTAL SCHEMA:
 * The field mappings in PORTAL_ADAPTER_MAPPING are based on documented GSTN
 * GSTR-3B auto-populated / offline summary JSON conventions and MUST be
 * confirmed against an actual downloaded GSTR-3B JSON file from gst.gov.in.
 *
 * Strict fail-closed policy:
 * - Never guess missing fields or silently default missing structures to zero.
 * - If required top-level keys or sub-structures are absent, renamed, or
 *   malformed, throw Gstr3bPortalImportError with actionable details.
 * - Convert all rupee values to exact integer paise via toPaise() (ZERO floats).
 */

import { getStateName } from '@/lib/gst/state-codes';
import { toPaise } from '@/lib/money';
import {
  addTaxHeadsPaise,
  getGstr3bRulesConfig,
  zeroTaxHeadsPaise,
} from './rules';
import {
  Gstr3bPortalSummarySchema,
  type Gstr3bPortalSummary,
  type Gstr3bTable31,
  type Gstr3bTable32Row,
  type Gstr3bTable4,
  type TaxHeadsPaise,
  type TaxLiabilityRowPaise,
} from './types';

// =============================================================================
// 1. Versioned Adapter Mapping Constant
// =============================================================================

/**
 * UNCONFIRMED: Must be verified against a real downloaded GSTR-3B auto-populated
 * JSON file from the GST portal (gst.gov.in) before marking adapter confirmed.
 */
export const PORTAL_ADAPTER_MAPPING = {
  schemaStatus: 'unconfirmed' as const,
  verificationNote:
    'UNCONFIRMED: Must be confirmed against a real downloaded GSTR-3B JSON file from gst.gov.in.',
  topLevel: {
    gstin: 'gstin',
    retPeriod: 'ret_period',
    table31: 'sup_details',
    table32: 'inter_sup',
    table4: 'itc_elg',
    optionalCharges: 'intr_ltfee',
  },
  supDetails: {
    osup_det: 'table31.outwardTaxable31a',
    osup_zero: 'table31.zeroRated31b',
    osup_nil_exmp: 'table31.nilExempt31c',
    isup_rev: 'table31.inwardRcm31d',
    osup_nongst: 'table31.nonGst31e',
  },
  supRowFields: {
    txval: 'taxableValuePaise',
    iamt: 'igstPaise',
    camt: 'cgstPaise',
    samt: 'sgstPaise',
    csamt: 'cessPaise',
  },
  interSup: {
    unreg_details: 'unregistered (unregisteredTaxablePaise, unregisteredIgstPaise)',
    comp_details: 'composition (compositionTaxablePaise, compositionIgstPaise)',
    uin_details: 'uin (uinTaxablePaise, uinIgstPaise)',
  },
  interSupRowFields: {
    pos: 'placeOfSupply',
    txval: 'taxable (paise)',
    iamt: 'igst (paise)',
  },
  itcElg: {
    itc_avl: {
      IMPG: 'table4.itc4A1ImportGoods',
      IMPS: 'table4.itc4A2ImportServices',
      ISRC: 'table4.itc4A3InwardRcm',
      ISD: 'table4.itc4A4Isd',
      OTH: 'table4.itc4A5AllOther',
    },
    itc_rev: {
      RUL: 'table4.itc4B1Rule38_42_43',
      OTH: 'table4.itc4B2Others',
    },
    itc_net: 'table4.itc4CNet',
    itc_inelg: {
      RUL: 'table4.itc4D1Sec17_5',
      OTH: 'table4.itc4D2Others',
    },
  },
  taxHeadFields: {
    iamt: 'igstPaise',
    camt: 'cgstPaise',
    samt: 'sgstPaise',
    csamt: 'cessPaise',
  },
} as const;

// =============================================================================
// 2. Types & Structured Error
// =============================================================================

export interface PortalImportAdapterConfig {
  adapter_version?: string;
  required_top_level_keys?: string[];
}

export type Gstr3bPortalImportErrorCode =
  | 'INVALID_JSON'
  | 'MISSING_REQUIRED_KEYS'
  | 'MALFORMED_STRUCTURE'
  | 'INVALID_VALUE';

export class Gstr3bPortalImportError extends Error {
  public readonly code: Gstr3bPortalImportErrorCode;
  public readonly adapterVersion: string;
  public readonly missingKeys: string[];
  public readonly invalidFields: string[];
  public readonly details?: unknown;

  constructor(
    message: string,
    options: {
      code: Gstr3bPortalImportErrorCode;
      adapterVersion: string;
      missingKeys?: string[];
      invalidFields?: string[];
      details?: unknown;
    }
  ) {
    super(message);
    this.name = 'Gstr3bPortalImportError';
    this.code = options.code;
    this.adapterVersion = options.adapterVersion;
    this.missingKeys = options.missingKeys ?? [];
    this.invalidFields = options.invalidFields ?? [];
    this.details = options.details;
  }
}

export type SafePortalImportResult =
  | { ok: true; data: Gstr3bPortalSummary }
  | { ok: false; error: Gstr3bPortalImportError; missingKeys: string[] };

// =============================================================================
// 3. Allowed Key Constants
// =============================================================================

const SUP_DETAILS_REQUIRED_KEYS = [
  'osup_det',
  'osup_zero',
  'osup_nil_exmp',
  'isup_rev',
  'osup_nongst',
] as const;

const ITC_ELG_REQUIRED_KEYS = [
  'itc_avl',
  'itc_rev',
  'itc_net',
  'itc_inelg',
] as const;

const SUP_ROW_ALLOWED_KEYS = new Set(['txval', 'iamt', 'camt', 'samt', 'csamt']);
const TAX_HEAD_ALLOWED_KEYS = new Set(['iamt', 'camt', 'samt', 'csamt']);
const TYPED_TAX_ROW_ALLOWED_KEYS = new Set(['ty', 'iamt', 'camt', 'samt', 'csamt']);
const INTER_SUP_ALLOWED_KEYS = new Set([
  'unreg_details',
  'comp_details',
  'uin_details',
]);
const INTER_SUP_ROW_ALLOWED_KEYS = new Set(['pos', 'txval', 'iamt']);

const ITC_AVL_TYPES = new Set(['IMPG', 'IMPS', 'ISRC', 'ISD', 'OTH']);
const ITC_REV_INELG_TYPES = new Set(['RUL', 'OTH']);

const GSTIN_PATTERN = /^[0-9]{2}[A-Z0-9]{13}$/;
const RET_PERIOD_PATTERN = /^(0[1-9]|1[0-2])20[0-9]{2}$/;
const POS_PATTERN = /^[0-9]{2}$/;

// =============================================================================
// 4. Internal Validation & Money Conversion Helpers
// =============================================================================

type PlainRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertPlainObject(
  value: unknown,
  path: string,
  adapterVersion: string
): PlainRecord {
  if (!isPlainObject(value)) {
    throw new Gstr3bPortalImportError(
      `Malformed portal JSON at "${path}": expected an object (adapter ${adapterVersion}).`,
      {
        code: 'MALFORMED_STRUCTURE',
        adapterVersion,
        invalidFields: [path],
      }
    );
  }
  return value;
}

function assertNoUnknownKeys(
  obj: PlainRecord,
  allowedKeys: Set<string>,
  path: string,
  adapterVersion: string
): void {
  const unknownKeys = Object.keys(obj).filter((k) => !allowedKeys.has(k));
  if (unknownKeys.length > 0) {
    throw new Gstr3bPortalImportError(
      `Unsupported portal JSON keys at "${path}": ${unknownKeys.join(', ')}. Portal format may differ from adapter ${adapterVersion}.`,
      {
        code: 'MALFORMED_STRUCTURE',
        adapterVersion,
        invalidFields: unknownKeys.map((k) => `${path}.${k}`),
        details: { unknownKeys },
      }
    );
  }
}

function parseRupeesFieldToPaise(
  value: unknown,
  fieldPath: string,
  adapterVersion: string
): number {
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new Gstr3bPortalImportError(
      `Invalid monetary value at "${fieldPath}": expected number or numeric string (adapter ${adapterVersion}).`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: [fieldPath],
      }
    );
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Gstr3bPortalImportError(
      `Non-finite monetary value at "${fieldPath}" (adapter ${adapterVersion}).`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: [fieldPath],
      }
    );
  }

  let paiseBig: bigint;
  try {
    paiseBig = toPaise(value);
  } catch (err) {
    throw new Gstr3bPortalImportError(
      `Invalid rupee amount at "${fieldPath}": ${err instanceof Error ? err.message : String(err)}`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: [fieldPath],
      }
    );
  }

  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  const minSafe = BigInt(Number.MIN_SAFE_INTEGER);
  if (paiseBig > maxSafe || paiseBig < minSafe) {
    throw new Gstr3bPortalImportError(
      `Monetary value out of safe integer paise range at "${fieldPath}".`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: [fieldPath],
      }
    );
  }

  return Number(paiseBig);
}

function parseTaxHeads(
  raw: unknown,
  path: string,
  adapterVersion: string,
  options: { allowExtraTy?: boolean; requireAtLeastOneTaxKey?: boolean } = {}
): TaxHeadsPaise {
  const obj = assertPlainObject(raw, path, adapterVersion);
  const allowed = options.allowExtraTy
    ? TYPED_TAX_ROW_ALLOWED_KEYS
    : TAX_HEAD_ALLOWED_KEYS;
  assertNoUnknownKeys(obj, allowed, path, adapterVersion);

  const presentTaxKeys = (['iamt', 'camt', 'samt', 'csamt'] as const).filter(
    (k) => obj[k] !== undefined
  );
  if (options.requireAtLeastOneTaxKey && presentTaxKeys.length === 0) {
    throw new Gstr3bPortalImportError(
      `Malformed tax structure at "${path}": expected at least one of iamt, camt, samt, csamt.`,
      {
        code: 'MALFORMED_STRUCTURE',
        adapterVersion,
        missingKeys: [`${path}.iamt`],
      }
    );
  }

  return {
    igstPaise:
      obj.iamt !== undefined
        ? parseRupeesFieldToPaise(obj.iamt, `${path}.iamt`, adapterVersion)
        : 0,
    cgstPaise:
      obj.camt !== undefined
        ? parseRupeesFieldToPaise(obj.camt, `${path}.camt`, adapterVersion)
        : 0,
    sgstPaise:
      obj.samt !== undefined
        ? parseRupeesFieldToPaise(obj.samt, `${path}.samt`, adapterVersion)
        : 0,
    cessPaise:
      obj.csamt !== undefined
        ? parseRupeesFieldToPaise(obj.csamt, `${path}.csamt`, adapterVersion)
        : 0,
  };
}

function parseSupDetailsRow(
  raw: unknown,
  rowKey: (typeof SUP_DETAILS_REQUIRED_KEYS)[number],
  adapterVersion: string,
  requireTaxKey: boolean
): TaxLiabilityRowPaise {
  const path = `sup_details.${rowKey}`;
  const obj = assertPlainObject(raw, path, adapterVersion);
  assertNoUnknownKeys(obj, SUP_ROW_ALLOWED_KEYS, path, adapterVersion);

  if (obj.txval === undefined || obj.txval === null) {
    throw new Gstr3bPortalImportError(
      `Missing required field "${path}.txval" in portal GSTR-3B JSON (adapter ${adapterVersion}).`,
      {
        code: 'MISSING_REQUIRED_KEYS',
        adapterVersion,
        missingKeys: [`${path}.txval`],
      }
    );
  }

  if (requireTaxKey) {
    const hasAnyTax = (['iamt', 'camt', 'samt', 'csamt'] as const).some(
      (k) => obj[k] !== undefined
    );
    if (!hasAnyTax) {
      throw new Gstr3bPortalImportError(
        `Malformed Table 3.1 row at "${path}": expected tax fields (iamt, camt, samt, csamt).`,
        {
          code: 'MALFORMED_STRUCTURE',
          adapterVersion,
          missingKeys: [`${path}.iamt`],
        }
      );
    }
  }

  return {
    taxableValuePaise: parseRupeesFieldToPaise(
      obj.txval,
      `${path}.txval`,
      adapterVersion
    ),
    igstPaise:
      obj.iamt !== undefined
        ? parseRupeesFieldToPaise(obj.iamt, `${path}.iamt`, adapterVersion)
        : 0,
    cgstPaise:
      obj.camt !== undefined
        ? parseRupeesFieldToPaise(obj.camt, `${path}.camt`, adapterVersion)
        : 0,
    sgstPaise:
      obj.samt !== undefined
        ? parseRupeesFieldToPaise(obj.samt, `${path}.samt`, adapterVersion)
        : 0,
    cessPaise:
      obj.csamt !== undefined
        ? parseRupeesFieldToPaise(obj.csamt, `${path}.csamt`, adapterVersion)
        : 0,
  };
}

function parseTable31(
  rawSupDetails: unknown,
  adapterVersion: string
): Gstr3bTable31 {
  const supDetails = assertPlainObject(
    rawSupDetails,
    'sup_details',
    adapterVersion
  );

  const missingSubKeys = SUP_DETAILS_REQUIRED_KEYS.filter(
    (k) => !(k in supDetails) || supDetails[k] === undefined || supDetails[k] === null
  ).map((k) => `sup_details.${k}`);

  if (missingSubKeys.length > 0) {
    throw new Gstr3bPortalImportError(
      `Missing required Table 3.1 sub-structures in portal JSON: ${missingSubKeys.join(', ')}. Verify downloaded file matches adapter ${adapterVersion}.`,
      {
        code: 'MISSING_REQUIRED_KEYS',
        adapterVersion,
        missingKeys: missingSubKeys,
      }
    );
  }

  assertNoUnknownKeys(
    supDetails,
    new Set<string>(SUP_DETAILS_REQUIRED_KEYS),
    'sup_details',
    adapterVersion
  );

  return {
    outwardTaxable31a: parseSupDetailsRow(
      supDetails.osup_det,
      'osup_det',
      adapterVersion,
      true
    ),
    zeroRated31b: parseSupDetailsRow(
      supDetails.osup_zero,
      'osup_zero',
      adapterVersion,
      false
    ),
    nilExempt31c: parseSupDetailsRow(
      supDetails.osup_nil_exmp,
      'osup_nil_exmp',
      adapterVersion,
      false
    ),
    inwardRcm31d: parseSupDetailsRow(
      supDetails.isup_rev,
      'isup_rev',
      adapterVersion,
      true
    ),
    nonGst31e: parseSupDetailsRow(
      supDetails.osup_nongst,
      'osup_nongst',
      adapterVersion,
      false
    ),
  };
}

function parseTable32(
  rawInterSup: unknown,
  adapterVersion: string
): Gstr3bTable32Row[] {
  if (rawInterSup === undefined) {
    return [];
  }

  const interSup = assertPlainObject(rawInterSup, 'inter_sup', adapterVersion);
  assertNoUnknownKeys(
    interSup,
    INTER_SUP_ALLOWED_KEYS,
    'inter_sup',
    adapterVersion
  );

  const byPos = new Map<
    string,
    {
      unregTax: bigint;
      unregIgst: bigint;
      compTax: bigint;
      compIgst: bigint;
      uinTax: bigint;
      uinIgst: bigint;
    }
  >();

  const ensurePos = (pos: string) => {
    let entry = byPos.get(pos);
    if (!entry) {
      entry = {
        unregTax: BigInt(0),
        unregIgst: BigInt(0),
        compTax: BigInt(0),
        compIgst: BigInt(0),
        uinTax: BigInt(0),
        uinIgst: BigInt(0),
      };
      byPos.set(pos, entry);
    }
    return entry;
  };

  const buckets = [
    { key: 'unreg_details', kind: 'unreg' as const },
    { key: 'comp_details', kind: 'comp' as const },
    { key: 'uin_details', kind: 'uin' as const },
  ];

  for (const bucket of buckets) {
    const rawList = interSup[bucket.key];
    if (rawList === undefined) continue;

    const listPath = `inter_sup.${bucket.key}`;
    if (!Array.isArray(rawList)) {
      throw new Gstr3bPortalImportError(
        `Malformed Table 3.2 field "${listPath}": expected an array.`,
        {
          code: 'MALFORMED_STRUCTURE',
          adapterVersion,
          invalidFields: [listPath],
        }
      );
    }

    for (let i = 0; i < rawList.length; i++) {
      const itemPath = `${listPath}[${i}]`;
      const item = assertPlainObject(rawList[i], itemPath, adapterVersion);
      assertNoUnknownKeys(
        item,
        INTER_SUP_ROW_ALLOWED_KEYS,
        itemPath,
        adapterVersion
      );

      if (typeof item.pos !== 'string') {
        throw new Gstr3bPortalImportError(
          `Missing or invalid "pos" at "${itemPath}".`,
          {
            code: 'INVALID_VALUE',
            adapterVersion,
            invalidFields: [`${itemPath}.pos`],
          }
        );
      }

      const pos = item.pos.trim();
      if (!POS_PATTERN.test(pos) || !getStateName(pos)) {
        throw new Gstr3bPortalImportError(
          `Unrecognized GST state code "${item.pos}" at "${itemPath}.pos".`,
          {
            code: 'INVALID_VALUE',
            adapterVersion,
            invalidFields: [`${itemPath}.pos`],
          }
        );
      }

      if (item.txval === undefined || item.iamt === undefined) {
        const missing: string[] = [];
        if (item.txval === undefined) missing.push(`${itemPath}.txval`);
        if (item.iamt === undefined) missing.push(`${itemPath}.iamt`);
        throw new Gstr3bPortalImportError(
          `Missing required Table 3.2 amounts at "${itemPath}": ${missing.join(', ')}.`,
          {
            code: 'MISSING_REQUIRED_KEYS',
            adapterVersion,
            missingKeys: missing,
          }
        );
      }

      const txvalPaise = BigInt(
        parseRupeesFieldToPaise(item.txval, `${itemPath}.txval`, adapterVersion)
      );
      const iamtPaise = BigInt(
        parseRupeesFieldToPaise(item.iamt, `${itemPath}.iamt`, adapterVersion)
      );

      const acc = ensurePos(pos);
      if (bucket.kind === 'unreg') {
        acc.unregTax += txvalPaise;
        acc.unregIgst += iamtPaise;
      } else if (bucket.kind === 'comp') {
        acc.compTax += txvalPaise;
        acc.compIgst += iamtPaise;
      } else {
        acc.uinTax += txvalPaise;
        acc.uinIgst += iamtPaise;
      }
    }
  }

  return Array.from(byPos.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pos, acc]) => ({
      placeOfSupply: pos,
      placeOfSupplyName: getStateName(pos) ?? `State ${pos}`,
      unregisteredTaxablePaise: Number(acc.unregTax),
      unregisteredIgstPaise: Number(acc.unregIgst),
      compositionTaxablePaise: Number(acc.compTax),
      compositionIgstPaise: Number(acc.compIgst),
      uinTaxablePaise: Number(acc.uinTax),
      uinIgstPaise: Number(acc.uinIgst),
    }));
}

function parseTypedItcArray(
  rawList: unknown,
  path: string,
  allowedTypes: Set<string>,
  adapterVersion: string
): Map<string, TaxHeadsPaise> {
  if (!Array.isArray(rawList)) {
    throw new Gstr3bPortalImportError(
      `Malformed Table 4 section "${path}": expected an array of typed entries.`,
      {
        code: 'MALFORMED_STRUCTURE',
        adapterVersion,
        invalidFields: [path],
      }
    );
  }

  const byType = new Map<string, TaxHeadsPaise>();

  for (let i = 0; i < rawList.length; i++) {
    const itemPath = `${path}[${i}]`;
    const obj = assertPlainObject(rawList[i], itemPath, adapterVersion);
    const ty = obj.ty;
    if (typeof ty !== 'string' || !allowedTypes.has(ty)) {
      throw new Gstr3bPortalImportError(
        `Invalid or missing ITC row type "ty" at "${itemPath}": expected one of [${Array.from(allowedTypes).join(', ')}].`,
        {
          code: 'INVALID_VALUE',
          adapterVersion,
          invalidFields: [`${itemPath}.ty`],
        }
      );
    }

    const heads = parseTaxHeads(obj, itemPath, adapterVersion, {
      allowExtraTy: true,
      requireAtLeastOneTaxKey: true,
    });
    const prev = byType.get(ty) ?? zeroTaxHeadsPaise();
    byType.set(ty, addTaxHeadsPaise(prev, heads));
  }

  return byType;
}

function parseTable4(rawItcElg: unknown, adapterVersion: string): Gstr3bTable4 {
  const itcElg = assertPlainObject(rawItcElg, 'itc_elg', adapterVersion);

  const missingSubKeys = ITC_ELG_REQUIRED_KEYS.filter(
    (k) => !(k in itcElg) || itcElg[k] === undefined || itcElg[k] === null
  ).map((k) => `itc_elg.${k}`);

  if (missingSubKeys.length > 0) {
    throw new Gstr3bPortalImportError(
      `Missing required Table 4 sub-structures in portal JSON: ${missingSubKeys.join(', ')}. Verify downloaded file matches adapter ${adapterVersion}.`,
      {
        code: 'MISSING_REQUIRED_KEYS',
        adapterVersion,
        missingKeys: missingSubKeys,
      }
    );
  }

  assertNoUnknownKeys(
    itcElg,
    new Set<string>(ITC_ELG_REQUIRED_KEYS),
    'itc_elg',
    adapterVersion
  );

  const avlMap = parseTypedItcArray(
    itcElg.itc_avl,
    'itc_elg.itc_avl',
    ITC_AVL_TYPES,
    adapterVersion
  );
  const revMap = parseTypedItcArray(
    itcElg.itc_rev,
    'itc_elg.itc_rev',
    ITC_REV_INELG_TYPES,
    adapterVersion
  );
  const inelgMap = parseTypedItcArray(
    itcElg.itc_inelg,
    'itc_elg.itc_inelg',
    ITC_REV_INELG_TYPES,
    adapterVersion
  );
  const netHeads = parseTaxHeads(
    itcElg.itc_net,
    'itc_elg.itc_net',
    adapterVersion,
    { requireAtLeastOneTaxKey: true }
  );

  return {
    itc4A1ImportGoods: avlMap.get('IMPG') ?? zeroTaxHeadsPaise(),
    itc4A2ImportServices: avlMap.get('IMPS') ?? zeroTaxHeadsPaise(),
    itc4A3InwardRcm: avlMap.get('ISRC') ?? zeroTaxHeadsPaise(),
    itc4A4Isd: avlMap.get('ISD') ?? zeroTaxHeadsPaise(),
    itc4A5AllOther: avlMap.get('OTH') ?? zeroTaxHeadsPaise(),
    itc4B1Rule38_42_43: revMap.get('RUL') ?? zeroTaxHeadsPaise(),
    itc4B2Others: revMap.get('OTH') ?? zeroTaxHeadsPaise(),
    itc4CNet: netHeads,
    itc4D1Sec17_5: inelgMap.get('RUL') ?? zeroTaxHeadsPaise(),
    itc4D2Others: inelgMap.get('OTH') ?? zeroTaxHeadsPaise(),
  };
}

function parseOptionalCharges(
  rawIntrLtfee: unknown,
  adapterVersion: string
): {
  portalInterestPaise?: TaxHeadsPaise;
  portalLateFeePaise?: TaxHeadsPaise;
} {
  if (rawIntrLtfee === undefined) {
    return {};
  }
  const obj = assertPlainObject(rawIntrLtfee, 'intr_ltfee', adapterVersion);
  assertNoUnknownKeys(
    obj,
    new Set(['intr_details', 'ltfee_details']),
    'intr_ltfee',
    adapterVersion
  );

  return {
    portalInterestPaise:
      obj.intr_details !== undefined
        ? parseTaxHeads(
            obj.intr_details,
            'intr_ltfee.intr_details',
            adapterVersion
          )
        : undefined,
    portalLateFeePaise:
      obj.ltfee_details !== undefined
        ? parseTaxHeads(
            obj.ltfee_details,
            'intr_ltfee.ltfee_details',
            adapterVersion
          )
        : undefined,
  };
}

// =============================================================================
// 5. Public Adapter Entrypoints
// =============================================================================

/**
 * Parses and validates an auto-populated GSTR-3B portal JSON payload into
 * exact integer-paise Gstr3bPortalSummary.
 *
 * Fail-closed: throws Gstr3bPortalImportError on missing keys, malformed
 * sub-structures, unrecognized field names, or invalid rupee values.
 */
export function parsePortalGstr3bJson(
  rawInput: unknown,
  config?: PortalImportAdapterConfig
): Gstr3bPortalSummary {
  const rulesAdapter = getGstr3bRulesConfig().rules.portal_import_adapter;
  const adapterVersion = config?.adapter_version ?? rulesAdapter.adapter_version;
  const requiredTopLevelKeys =
    config?.required_top_level_keys ?? rulesAdapter.required_top_level_keys;

  let parsedRaw: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed === '') {
      throw new Gstr3bPortalImportError(
        `Portal JSON input is empty (adapter ${adapterVersion}).`,
        {
          code: 'INVALID_JSON',
          adapterVersion,
        }
      );
    }
    try {
      parsedRaw = JSON.parse(trimmed);
    } catch (err) {
      throw new Gstr3bPortalImportError(
        `Invalid JSON in GSTR-3B portal file: ${err instanceof Error ? err.message : String(err)}`,
        {
          code: 'INVALID_JSON',
          adapterVersion,
        }
      );
    }
  }

  const root = assertPlainObject(parsedRaw, '$', adapterVersion);

  const missingTopKeys = requiredTopLevelKeys.filter(
    (k) => !(k in root) || root[k] === undefined || root[k] === null
  );
  if (missingTopKeys.length > 0) {
    throw new Gstr3bPortalImportError(
      `Missing required top-level GSTR-3B portal JSON keys: ${missingTopKeys.join(', ')}. Expected format for adapter ${adapterVersion}.`,
      {
        code: 'MISSING_REQUIRED_KEYS',
        adapterVersion,
        missingKeys: missingTopKeys,
      }
    );
  }

  if (typeof root.gstin !== 'string') {
    throw new Gstr3bPortalImportError(
      `Invalid "gstin" in portal JSON: expected string (adapter ${adapterVersion}).`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: ['gstin'],
      }
    );
  }
  const gstin = root.gstin.trim().toUpperCase();
  if (!GSTIN_PATTERN.test(gstin)) {
    throw new Gstr3bPortalImportError(
      `Invalid "gstin" format "${root.gstin}" in portal JSON.`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: ['gstin'],
      }
    );
  }

  if (typeof root.ret_period !== 'string') {
    throw new Gstr3bPortalImportError(
      `Invalid "ret_period" in portal JSON: expected MMYYYY string (adapter ${adapterVersion}).`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: ['ret_period'],
      }
    );
  }
  const retPeriod = root.ret_period.trim();
  if (!RET_PERIOD_PATTERN.test(retPeriod)) {
    throw new Gstr3bPortalImportError(
      `Invalid "ret_period" "${root.ret_period}": expected MMYYYY (e.g. 112026).`,
      {
        code: 'INVALID_VALUE',
        adapterVersion,
        invalidFields: ['ret_period'],
      }
    );
  }

  const table31 = parseTable31(root.sup_details, adapterVersion);
  const table32 = parseTable32(root.inter_sup, adapterVersion);
  const table4 = parseTable4(root.itc_elg, adapterVersion);
  const charges = parseOptionalCharges(root.intr_ltfee, adapterVersion);

  return Gstr3bPortalSummarySchema.parse({
    adapterVersion,
    gstin,
    retPeriod,
    table31,
    table32,
    table4,
    ...charges,
  });
}

/**
 * Non-throwing wrapper around parsePortalGstr3bJson returning a discriminated
 * result object with missingKeys for UI / Server Action consumption.
 */
export function safeParsePortalGstr3bJson(
  rawInput: unknown,
  config?: PortalImportAdapterConfig
): SafePortalImportResult {
  try {
    const data = parsePortalGstr3bJson(rawInput, config);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof Gstr3bPortalImportError) {
      return { ok: false, error: err, missingKeys: err.missingKeys };
    }
    const rulesAdapter = getGstr3bRulesConfig().rules.portal_import_adapter;
    const wrapped = new Gstr3bPortalImportError(
      err instanceof Error ? err.message : String(err),
      {
        code: 'MALFORMED_STRUCTURE',
        adapterVersion: config?.adapter_version ?? rulesAdapter.adapter_version,
      }
    );
    return { ok: false, error: wrapped, missingKeys: [] };
  }
}
