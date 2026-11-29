// NEEDS_NATIVE_REVIEW
import type { CaseTemplateContext } from '../types';
import { formatPeriodFp, formatRupeesPlain } from '../types';

/**
 * Deterministic Marathi reminder template for supplier reconciliation discrepancies.
 * Adheres strictly to docs/AGENT_HEADER.md statutory wording rules:
 * - "Interest under Section 50"
 * - "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 * - Section 16(2) compliance.
 */
export function renderMarathiTemplate(ctx: CaseTemplateContext): string {
  const periodLabel = formatPeriodFp(ctx.periodFp);
  const totalRupees = formatRupeesPlain(ctx.totalItcAtRisk);

  const lines: string[] = [
    `सस्नेह नमस्कार ${ctx.supplierName},`,
    '',
    `हा संदेश ${ctx.clientName} (GSTIN: ${ctx.clientGstin}) यांच्याकडून पाठवण्यात येत आहे.`,
    '',
    `${periodLabel} या कालावधीच्या GST इनवर्ड रिकन्सिलिएशन दरम्यान काही इनव्हॉइसेसमध्ये विसंगती आढळली आहे, ज्यामुळे एकूण रु. ${totalRupees} चे इनपुट टॅक्स क्रेडिट (ITC) प्रलंबित किंवा धोक्यात आहे.`,
    '',
    'संबंधित इनव्हॉइसेसचा तपशील:',
  ];

  for (let i = 0; i < ctx.invoices.length; i++) {
    const inv = ctx.invoices[i];
    const taxableStr = formatRupeesPlain(inv.taxableAmount);
    const taxStr = formatRupeesPlain(inv.taxAmount);
    const reason =
      inv.discrepancyType === 'missing_in_2b'
        ? 'GSTR-2B / IMS मध्ये दिसत नाही आहे'
        : inv.discrepancyType === 'tax_mismatch'
          ? `कर रक्कमेत फरक (फरक: रु. ${formatRupeesPlain(inv.differenceAmount ?? 0)})`
          : `करपात्र मूल्यात फरक (फरक: रु. ${formatRupeesPlain(inv.differenceAmount ?? 0)})`;

    lines.push(
      `${i + 1}. इनव्हॉइस क्र: ${inv.invoiceNumber} | दिनांक: ${inv.invoiceDate} | करपात्र रक्कम: रु. ${taxableStr} | कर: रु. ${taxStr}`
    );
    lines.push(`   स्थिती: ${reason}`);
  }

  lines.push('');
  lines.push(
    'CGST कायद्याच्या कलम 16(2) नुसार, ITC मिळण्यासाठी आपल्या GSTR-1 मध्ये योग्य नोंद असणे आवश्यक आहे. नियमांनुसार: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
  );
  lines.push(
    'यामध्ये उशीर झाल्यास Interest under Section 50 लागू होऊ शकते आणि Rule 37A अन्वये ITC रिव्हर्स करावे लागू शकते.'
  );
  lines.push('');
  lines.push(
    'कृपया आपल्या नोंदी तपासून हे इनव्हॉइसेस लवकरात लवकर आपल्या GSTR-1 मध्ये समाविष्ट करावेत किंवा आवश्यक दुरुस्ती करावी, ही नम्र विनंती.'
  );
  lines.push('');
  lines.push('आपला नम्र,');
  lines.push(`${ctx.clientName}`);

  return lines.join('\n');
}
