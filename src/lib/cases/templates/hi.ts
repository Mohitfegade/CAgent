// NEEDS_NATIVE_REVIEW
import type { CaseTemplateContext } from '../types';
import { formatPeriodFp, formatRupeesPlain } from '../types';

/**
 * Deterministic Hindi reminder template for supplier reconciliation discrepancies.
 * Adheres strictly to docs/AGENT_HEADER.md statutory wording rules:
 * - "Interest under Section 50"
 * - "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 * - Section 16(2) compliance.
 */
export function renderHindiTemplate(ctx: CaseTemplateContext): string {
  const periodLabel = formatPeriodFp(ctx.periodFp);
  const totalRupees = formatRupeesPlain(ctx.totalItcAtRisk);

  const lines: string[] = [
    `प्रिय ${ctx.supplierName},`,
    '',
    `नमस्ते। यह संदेश ${ctx.clientName} (GSTIN: ${ctx.clientGstin}) की ओर से है।`,
    '',
    `अवधि ${periodLabel} के लिए हमारे आंतरिक GST मिलान (Reconciliation) के दौरान कुछ इनवॉइस में विसंगतियां पाई गई हैं, जिसके कारण कुल रु. ${totalRupees} का इनपुट टैक्स क्रेडिट (ITC) जोखिम में है।`,
    '',
    'संबंधित इनवॉइस का विवरण:',
  ];

  for (let i = 0; i < ctx.invoices.length; i++) {
    const inv = ctx.invoices[i];
    const taxableStr = formatRupeesPlain(inv.taxableAmount);
    const taxStr = formatRupeesPlain(inv.taxAmount);
    const reason =
      inv.discrepancyType === 'missing_in_2b'
        ? 'GSTR-2B / IMS में प्रदर्शित नहीं हो रहा है'
        : inv.discrepancyType === 'tax_mismatch'
          ? `कर राशि में अंतर (अंतर: रु. ${formatRupeesPlain(inv.differenceAmount ?? 0)})`
          : `कर योग्य मूल्य में अंतर (अंतर: रु. ${formatRupeesPlain(inv.differenceAmount ?? 0)})`;

    lines.push(
      `${i + 1}. इनवॉइस क्र: ${inv.invoiceNumber} | दिनांक: ${inv.invoiceDate} | कर योग्य राशि: रु. ${taxableStr} | कर: रु. ${taxStr}`
    );
    lines.push(`   स्थिति: ${reason}`);
  }

  lines.push('');
  lines.push(
    'CGST अधिनियम की धारा 16(2) के अनुसार, ITC का लाभ लेने हेतु आपके GSTR-1 में सही विवरण होना अनिवार्य है। वैधानिक नियमों के तहत: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
  );
  lines.push(
    'देरी या विसंगति के कारण Interest under Section 50 और Rule 37A के तहत ITC रिवर्सल की स्थिति उत्पन्न हो सकती है।'
  );
  lines.push('');
  lines.push(
    'कृपया इन इनवॉइस की अपने रिकॉर्ड में जांच करें और अपने आगामी GSTR-1 में शामिल करने या आवश्यक संशोधन करने की कृपा करें।'
  );
  lines.push('');
  lines.push('सादर,');
  lines.push(`${ctx.clientName}`);

  return lines.join('\n');
}
