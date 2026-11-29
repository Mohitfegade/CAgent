import type { TdsEntityType, TdsPanStatus } from './types';

const PAN_FORMAT_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const PAN_FOURTH_CHAR_ENTITY_MAP: Readonly<Record<string, TdsEntityType>> = {
  P: 'individual',
  H: 'huf',
  C: 'company',
  F: 'firm',
  A: 'aop',
  B: 'boi',
  T: 'trust',
  L: 'local_authority',
  G: 'govt',
};

export interface ParseAndValidatePanInput {
  pan?: string | null;
  declaredEntityType?: TdsEntityType | null;
  isInoperative?: boolean;
}

export interface PanValidationResult {
  validFormat: boolean;
  normalizedPan: string | null;
  status: TdsPanStatus;
  fourthChar: string | null;
  derivedEntityType: TdsEntityType;
  entityMismatch: boolean;
  flags: string[];
}

/**
 * Parses and validates an Indian 10-character PAN, extracts the 4th-character
 * entity status, and detects mismatches against any declared entity type.
 */
export function parseAndValidatePan(
  input: ParseAndValidatePanInput
): PanValidationResult {
  const raw = typeof input.pan === 'string' ? input.pan.trim().toUpperCase() : '';

  if (!raw) {
    return {
      validFormat: false,
      normalizedPan: null,
      status: 'missing',
      fourthChar: null,
      derivedEntityType: 'unknown',
      entityMismatch: false,
      flags: ['PAN_MISSING'],
    };
  }

  if (!PAN_FORMAT_REGEX.test(raw)) {
    return {
      validFormat: false,
      normalizedPan: raw,
      status: 'invalid',
      fourthChar: null,
      derivedEntityType: 'unknown',
      entityMismatch: false,
      flags: ['INVALID_PAN_FORMAT'],
    };
  }

  const fourthChar = raw[3];
  const derivedEntityType: TdsEntityType =
    PAN_FOURTH_CHAR_ENTITY_MAP[fourthChar] ?? 'unknown';

  const flags: string[] = [];

  if (derivedEntityType === 'unknown') {
    flags.push('UNMAPPED_FOURTH_CHAR');
  }

  const hasDeclared =
    Boolean(input.declaredEntityType) && input.declaredEntityType !== 'unknown';
  const entityMismatch =
    hasDeclared &&
    derivedEntityType !== 'unknown' &&
    input.declaredEntityType !== derivedEntityType;

  if (entityMismatch) {
    flags.push('ENTITY_TYPE_MISMATCH');
  }

  let status: TdsPanStatus = 'valid';
  if (input.isInoperative === true) {
    status = 'inoperative';
    flags.push('PAN_INOPERATIVE');
  }

  return {
    validFormat: true,
    normalizedPan: raw,
    status,
    fourthChar,
    derivedEntityType,
    entityMismatch,
    flags,
  };
}
