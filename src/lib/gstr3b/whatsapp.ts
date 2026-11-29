import { toRupees } from '@/lib/money';
import { parseFp } from '@/lib/period';
import {
  buildWhatsAppShareUrl,
  formatRupeesPlain,
  type CaseLanguage,
  type CaseTemplateContext,
  type CaseTemplateInvoice,
} from '@/lib/cases/types';
import { verifyDraftText } from '@/lib/cases/verify-text';

export interface BuildGstr3bPaymentReminderInput {
  lang: CaseLanguage;
  clientName: string;
  clientGstin: string;
  period: string;
  /** Cash tax + estimated charges payable via PMT-06 in integer paise (never float) */
  cashPayablePaise: number;
  dueDateLabel: string;
  phone?: string | null;
}

export interface Gstr3bPaymentReminderDraft {
  valid: boolean;
  lang: CaseLanguage;
  body: string;
  message: string;
  whatsappUrl: string;
  errors: string[];
}

function formatPeriodFriendly(period: string): string {
  try {
    const parsed = parseFp(period);
    return `${parsed.monthName} ${parsed.year}`;
  } catch {
    return period;
  }
}

function buildGroundingContext(
  input: BuildGstr3bPaymentReminderInput,
  cashPayableRupees: number
): CaseTemplateContext {
  const invoices: CaseTemplateInvoice[] = [];

  // Ground any explicit DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD dates appearing in dueDateLabel
  const dateMatches =
    input.dueDateLabel.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{2}[-/]\d{2}[-/]\d{4}\b/g) ?? [];
  for (const dateStr of dateMatches) {
    invoices.push({
      invoiceNumber: `PMT06-${input.period}`,
      invoiceDate: dateStr,
      taxableAmount: cashPayableRupees,
      taxAmount: 0,
      discrepancyType: 'missing_in_2b',
    });
  }

  return {
    supplierName: input.clientName.trim(),
    supplierGstin: input.clientGstin.trim(),
    clientName: input.clientName.trim(),
    clientGstin: input.clientGstin.trim(),
    periodFp: input.period.trim(),
    totalItcAtRisk: cashPayableRupees,
    invoices,
  };
}

function formatReminderBody(
  input: BuildGstr3bPaymentReminderInput,
  amountPlain: string,
  periodLabel: string
): string {
  const clientName = input.clientName.trim();
  const clientGstin = input.clientGstin.trim();
  const dueDateLabel = input.dueDateLabel.trim();

  if (input.lang === 'hi') {
    if (input.cashPayablePaise === 0) {
      return `नमस्ते ${clientName} (${clientGstin}), ${periodLabel} के लिए आपका मासिक जीएसटी रिटर्न तैयार है और कोई अतिरिक्त नकद कर देय नहीं है (रु. ${amountPlain})। कृपया ${dueDateLabel} तक हमारी टीम को अंतिम पुष्टि दें ताकि समय पर रिटर्न दाखिल किया जा सके।`;
    }
    return `नमस्ते ${clientName} (${clientGstin}), ${periodLabel} के लिए आपका मासिक जीएसटी कर भुगतान (चालान) रु. ${amountPlain} है। कृपया ${dueDateLabel} तक भुगतान कर दें ताकि आपका रिटर्न समय पर जमा हो सके और विलंब शुल्क या धारा 50 के तहत ब्याज से बचा जा सके।`;
  }

  if (input.lang === 'mr') {
    if (input.cashPayablePaise === 0) {
      return `नमस्कार ${clientName} (${clientGstin}), ${periodLabel} साठी तुमचे मासिक जीएसटी रिटर्न तयार आहे आणि कोणताही अतिरिक्त रोख कर भरायचा नाही (रु. ${amountPlain}). कृपया ${dueDateLabel} पर्यंत आमच्या टीमला अंतिम मंजुरी द्या जेणेकरून रिटर्न वेळेत भरता येईल.`;
    }
    return `नमस्कार ${clientName} (${clientGstin}), ${periodLabel} साठी तुमचा मासिक जीएसटी कर भरणा (चलन) रु. ${amountPlain} आहे. कृपया ${dueDateLabel} पर्यंत रक्कम भरा जेणेकरून तुमचे रिटर्न वेळेत भरता येईल आणि विलंब शुल्क किंवा कलम 50 अंतर्गत व्याज टाळता येईल.`;
  }

  // English ('en') — plain, zero-jargon MSME payment reminder
  if (input.cashPayablePaise === 0) {
    return `Hello ${clientName} (${clientGstin}), your monthly GST return for ${periodLabel} is ready with Rs. ${amountPlain} cash tax payable. Please share your confirmation by ${dueDateLabel} so we can complete filing on time.`;
  }
  return `Hello ${clientName} (${clientGstin}), your monthly GST tax payment (challan) for ${periodLabel} is Rs. ${amountPlain}. Please arrange payment by ${dueDateLabel} so we can complete your return on time and avoid late fee or interest under Section 50.`;
}

/**
 * Builds a zero-jargon GSTR-3B payment reminder WhatsApp draft in `en`, `hi`, or `mr`,
 * verifies all numbers/dates/statutory wording via `verifyDraftText`, and returns a
 * click-to-chat `https://wa.me/...` link (never sends automatically).
 */
export function buildGstr3bPaymentReminderDraft(
  input: BuildGstr3bPaymentReminderInput
): Gstr3bPaymentReminderDraft {
  if (!Number.isInteger(input.cashPayablePaise) || input.cashPayablePaise < 0) {
    throw new TypeError(
      `cashPayablePaise must be a non-negative integer paise value, got ${input.cashPayablePaise}`
    );
  }
  if (!input.clientName || !input.clientName.trim()) {
    throw new Error('clientName is required.');
  }
  if (!input.clientGstin || !input.clientGstin.trim()) {
    throw new Error('clientGstin is required.');
  }
  if (!/^(0[1-9]|1[0-2])20[0-9]{2}$/.test(input.period.trim())) {
    throw new Error(`Invalid period format "${input.period}". Expected MMYYYY.`);
  }
  if (!input.dueDateLabel || !input.dueDateLabel.trim()) {
    throw new Error('dueDateLabel is required.');
  }

  const cashPayableRupees = toRupees(BigInt(input.cashPayablePaise));
  const amountPlain = formatRupeesPlain(cashPayableRupees);
  const periodLabel = formatPeriodFriendly(input.period.trim());

  const body = formatReminderBody(input, amountPlain, periodLabel);
  const context = buildGroundingContext(input, cashPayableRupees);
  const verification = verifyDraftText(body, context);

  const whatsappUrl = verification.valid
    ? buildWhatsAppShareUrl(input.phone, body) ??
      `https://wa.me/?text=${encodeURIComponent(body)}`
    : '';

  return {
    valid: verification.valid,
    lang: input.lang,
    body,
    message: body,
    whatsappUrl,
    errors: verification.errors,
  };
}
