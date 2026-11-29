/**
 * GST Saathi — Supplier Case Domain Types & Formatting Helpers
 */

export type CaseLanguage = 'en' | 'hi' | 'mr';

export type CaseState = 'open' | 'awaiting_supplier' | 'resolved' | 'abandoned';

export type CaseActorKind = 'code' | 'human';

export type DraftActionStatus =
  | 'draft_requires_approval'
  | 'approved'
  | 'rejected'
  | 'sent_marked';

export interface CaseTemplateInvoice {
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD or DD/MM/YYYY
  taxableAmount: number;
  taxAmount: number;
  discrepancyType: 'missing_in_2b' | 'tax_mismatch' | 'taxable_value_mismatch';
  differenceAmount?: number;
}

export interface CaseTemplateContext {
  supplierName: string;
  supplierGstin: string;
  clientName: string;
  clientGstin: string;
  periodFp: string; // MMYYYY format (e.g. '102026')
  totalItcAtRisk: number;
  invoices: CaseTemplateInvoice[];
}

export interface CaseEventTraceItem {
  id: string;
  caseId: string;
  actorKind: CaseActorKind;
  actorId: string | null;
  actorEmail?: string | null;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface DraftActionItem {
  id: string;
  caseId: string;
  language: CaseLanguage;
  body: string;
  payloadHash: string;
  status: DraftActionStatus;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CaseItemDetail {
  id: string;
  caseId: string;
  invoiceId: string | null;
  resultId: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  taxableAmount: number | null;
  taxAmount: number | null;
  matchPass: string | null;
  status2b: string | null;
  itcAtRisk: number | null;
}

export interface CaseSummaryItem {
  id: string;
  firmId: string;
  clientId: string;
  clientName: string;
  clientGstin: string;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  supplierPhone?: string | null;
  periodFp: string;
  state: CaseState;
  totalItcAtRisk: number;
  nextActionAt: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  closeNote?: string | null;
  itemsCount: number;
  draftsCount: number;
  latestDraftStatus?: DraftActionStatus | null;
}

export interface CaseDetailData {
  caseItem: CaseSummaryItem;
  items: CaseItemDetail[];
  events: CaseEventTraceItem[];
  drafts: DraftActionItem[];
  supplierPhone?: string | null;
}

/**
 * Formats a 6-digit period_fp string (MMYYYY) into a friendly label like "October 2026".
 */
export function formatPeriodFp(periodFp: string): string {
  if (!periodFp || periodFp.length !== 6) return periodFp || '';
  const monthIdx = parseInt(periodFp.slice(0, 2), 10);
  const year = periodFp.slice(2);
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const name = months[monthIdx - 1];
  return name ? `${name} ${year}` : periodFp;
}

/**
 * Deterministically formats rupee values with 2 decimal places and Indian numbering grouping.
 * Output contains ONLY plain ASCII digits, commas, and period (no currency symbol or spaces).
 */
export function formatRupeesPlain(amount: number): string {
  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const fixed = absAmount.toFixed(2);
  const [intPart, decPart] = fixed.split('.');

  // Indian number formatting: last 3 digits, then groups of 2
  let result = '';
  if (intPart.length <= 3) {
    result = intPart;
  } else {
    const lastThree = intPart.slice(-3);
    const remaining = intPart.slice(0, -3);
    const groups: string[] = [];
    for (let i = remaining.length; i > 0; i -= 2) {
      const start = Math.max(0, i - 2);
      groups.unshift(remaining.slice(start, i));
    }
    result = groups.join(',') + ',' + lastThree;
  }

  return `${isNegative ? '-' : ''}${result}.${decPart}`;
}

/**
 * Builds a WhatsApp wa.me click-to-chat URL with prefilled text.
 * Returns null if no phone is provided.
 */
export function buildWhatsAppShareUrl(
  phone: string | undefined | null,
  body: string
): string | null {
  if (!phone) return null;
  // Clean phone: keep only digits
  const digitsOnly = phone.replace(/\D/g, '');
  if (!digitsOnly || digitsOnly.length < 10) return null;

  // Add 91 prefix if exactly 10 digits
  const standardPhone = digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly;
  return `https://wa.me/${standardPhone}?text=${encodeURIComponent(body)}`;
}
