import {
  buildWhatsAppShareUrl,
  formatRupeesPlain,
  type CaseLanguage,
  type CaseTemplateContext,
  type CaseTemplateInvoice,
} from '@/lib/cases/types';
import { verifyDraftText, type DraftVerificationResult } from '@/lib/cases/verify-text';

export type EwayWhatsAppDraftKind = 'missing_part_b' | 'expiring_soon';

export interface BuildEwayWhatsAppDraftInput {
  kind: EwayWhatsAppDraftKind;
  lang: CaseLanguage;
  invoiceNo: string;
  invoiceDate: string;
  /** Document total in integer paise — never pass floats */
  docTotalPaise: number;
  clientName: string;
  clientGstin: string;
  ewbNumber?: string | null;
  validUntilIst?: string | null;
  portalUrl?: string | null;
  phone?: string | null;
}

export interface EwayWhatsAppDraftResult {
  kind: EwayWhatsAppDraftKind;
  lang: CaseLanguage;
  message: string;
  whatsappUrl: string;
  verification: DraftVerificationResult;
}

function derivePeriodFpFromDate(dateStr: string): string {
  const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (isoMatch) {
    return `${isoMatch[2]}${isoMatch[1]}`;
  }
  const dmyMatch = dateStr.match(/^\d{2}[-/](\d{2})[-/](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1]}${dmyMatch[2]}`;
  }
  return '012026';
}

function buildGroundingContext(input: BuildEwayWhatsAppDraftInput): CaseTemplateContext {
  const docTotalRupees = input.docTotalPaise / 100;
  const invoices: CaseTemplateInvoice[] = [
    {
      invoiceNumber: input.invoiceNo.trim(),
      invoiceDate: input.invoiceDate.trim(),
      taxableAmount: docTotalRupees,
      taxAmount: 0,
      discrepancyType: 'missing_in_2b',
    },
  ];

  // Ground any date appearing inside validUntilIst so verifyDraftText recognizes it
  if (input.validUntilIst) {
    const validDates =
      input.validUntilIst.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{2}[-/]\d{2}[-/]\d{4}\b/g) || [];
    for (const d of validDates) {
      if (d !== input.invoiceDate.trim()) {
        invoices.push({
          invoiceNumber: input.ewbNumber?.trim() || input.invoiceNo.trim(),
          invoiceDate: d,
          taxableAmount: docTotalRupees,
          taxAmount: 0,
          discrepancyType: 'missing_in_2b',
        });
      }
    }
  }

  return {
    supplierName: input.clientName.trim(),
    supplierGstin: input.clientGstin.trim(),
    clientName: input.clientName.trim(),
    clientGstin: input.clientGstin.trim(),
    periodFp: derivePeriodFpFromDate(input.invoiceDate.trim()),
    totalItcAtRisk: docTotalRupees,
    invoices,
  };
}

function formatMessage(input: BuildEwayWhatsAppDraftInput, amountPlain: string): string {
  const clientName = input.clientName.trim();
  const clientGstin = input.clientGstin.trim();
  const invoiceNo = input.invoiceNo.trim();
  const invoiceDate = input.invoiceDate.trim();
  const ewbNo = input.ewbNumber?.trim() || '';
  const validUntil = input.validUntilIst?.trim() || '';
  const portal = input.portalUrl?.trim() || '';

  if (input.lang === 'hi') {
    const portalPart = portal ? ` पोर्टल: ${portal}` : '';
    if (input.kind === 'missing_part_b') {
      return `नमस्ते ${clientName} (${clientGstin}), इनवॉइस क्र: ${invoiceNo} (दिनांक ${invoiceDate}, राशि रु. ${amountPlain}) के लिए ई-वे बिल पार्ट-बी (वाहन/परिवहन विवरण) लंबित है। कृपया प्रेषण से पहले वाहन नंबर / एलआर विवरण साझा करें।${portalPart}`;
    }
    const ewbPart = ewbNo ? ` (${ewbNo})` : '';
    const validPart = validUntil ? ` (वैधता: ${validUntil})` : '';
    return `नमस्ते ${clientName} (${clientGstin}), इनवॉइस क्र: ${invoiceNo} (दिनांक ${invoiceDate}, राशि रु. ${amountPlain}) का ई-वे बिल${ewbPart} जल्द समाप्त होने वाला है${validPart}। यदि माल अभी भी मार्ग में है, तो कृपया बताएं ताकि समय सीमा के भीतर वैधता बढ़ाई जा सके।${portalPart}`;
  }

  if (input.lang === 'mr') {
    const portalPart = portal ? ` पोर्टल: ${portal}` : '';
    if (input.kind === 'missing_part_b') {
      return `नमस्कार ${clientName} (${clientGstin}), इनव्हॉइस क्र: ${invoiceNo} (दिनांक ${invoiceDate}, रक्कम रु. ${amountPlain}) साठी ई-वे बिल पार्ट-बी (वाहन/वाहतूक तपशील) प्रलंबित आहे. कृपया माल रवाना होण्यापूर्वी वाहन क्रमांक / एलआर तपशील शेअर करा.${portalPart}`;
    }
    const ewbPart = ewbNo ? ` (${ewbNo})` : '';
    const validPart = validUntil ? ` (वैधता: ${validUntil})` : '';
    return `नमस्कार ${clientName} (${clientGstin}), इनव्हॉइस क्र: ${invoiceNo} (दिनांक ${invoiceDate}, रक्कम रु. ${amountPlain}) साठी ई-वे बिल${ewbPart} लवकरच कालबाह्य होणार आहे${validPart}. माल अद्याप मार्गात असल्यास कृपया कळवा जेणेकरून मुदतीपूर्वी वैधता वाढवता येईल.${portalPart}`;
  }

  // Default: English ('en')
  const portalPart = portal ? ` Portal: ${portal}` : '';
  if (input.kind === 'missing_part_b') {
    return `Hello ${clientName} (${clientGstin}), E-Way Bill Part B (vehicle/transport details) is pending for Invoice No: ${invoiceNo} dated ${invoiceDate} (Amount: Rs. ${amountPlain}). Please share the vehicle number / LR details so we can update Part B before dispatch.${portalPart}`;
  }
  const ewbPart = ewbNo ? ` (${ewbNo})` : '';
  const validPart = validUntil ? ` (valid until ${validUntil})` : '';
  return `Hello ${clientName} (${clientGstin}), E-Way Bill${ewbPart} for Invoice No: ${invoiceNo} dated ${invoiceDate} (Amount: Rs. ${amountPlain}) is expiring soon${validPart}. Please confirm if goods are still in transit so validity can be extended within the permitted window.${portalPart}`;
}

/**
 * Builds a grounded WhatsApp click-to-chat draft in en/hi/mr for missing Part B
 * or expiring E-Way Bills, verifies it via verifyDraftText, and returns a wa.me URL.
 * No automated sending is performed — a human must click to open WhatsApp.
 */
export function buildEwayWhatsAppDraft(
  input: BuildEwayWhatsAppDraftInput
): EwayWhatsAppDraftResult {
  if (!Number.isInteger(input.docTotalPaise) || input.docTotalPaise < 0) {
    throw new Error('docTotalPaise must be a non-negative integer in paise.');
  }
  if (!input.invoiceNo || !input.invoiceNo.trim()) {
    throw new Error('invoiceNo is required.');
  }
  if (!input.invoiceDate || !input.invoiceDate.trim()) {
    throw new Error('invoiceDate is required.');
  }

  const amountPlain = formatRupeesPlain(input.docTotalPaise / 100);
  const message = formatMessage(input, amountPlain);
  const context = buildGroundingContext(input);
  const verification = verifyDraftText(message, context);

  if (!verification.valid) {
    throw new Error(`E-Way WhatsApp draft failed verification: ${verification.errors.join('; ')}`);
  }

  const whatsappUrl =
    buildWhatsAppShareUrl(input.phone, message) ??
    `https://wa.me/?text=${encodeURIComponent(message)}`;

  return {
    kind: input.kind,
    lang: input.lang,
    message,
    whatsappUrl,
    verification,
  };
}
