import type { CaseTemplateContext } from '../types';
import { formatPeriodFp, formatRupeesPlain } from '../types';

/**
 * Deterministic English reminder template for supplier reconciliation discrepancies.
 * Adheres strictly to docs/AGENT_HEADER.md statutory wording rules:
 * - "Interest under Section 50"
 * - "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 * - Section 16(2) and Section 16(4) compliance.
 */
export function renderEnglishTemplate(ctx: CaseTemplateContext): string {
  const periodLabel = formatPeriodFp(ctx.periodFp);
  const totalRupees = formatRupeesPlain(ctx.totalItcAtRisk);

  const lines: string[] = [
    `Dear ${ctx.supplierName},`,
    '',
    `Greetings from ${ctx.clientName} (GSTIN: ${ctx.clientGstin}).`,
    '',
    `During our inward GST reconciliation for ${periodLabel}, we identified discrepancy items where Input Tax Credit (ITC) of Rs. ${totalRupees} is currently blocked or pending.`,
    '',
    'Details of affected invoice(s):',
  ];

  for (let i = 0; i < ctx.invoices.length; i++) {
    const inv = ctx.invoices[i];
    const taxableStr = formatRupeesPlain(inv.taxableAmount);
    const taxStr = formatRupeesPlain(inv.taxAmount);
    const reason =
      inv.discrepancyType === 'missing_in_2b'
        ? 'Invoice not appearing in GSTR-2B / IMS'
        : inv.discrepancyType === 'tax_mismatch'
          ? `Tax amount mismatch (Difference: Rs. ${formatRupeesPlain(inv.differenceAmount ?? 0)})`
          : `Taxable value mismatch (Difference: Rs. ${formatRupeesPlain(inv.differenceAmount ?? 0)})`;

    lines.push(
      `${i + 1}. Invoice No: ${inv.invoiceNumber} | Date: ${inv.invoiceDate} | Taxable: Rs. ${taxableStr} | Tax: Rs. ${taxStr}`
    );
    lines.push(`   Status: ${reason}`);
  }

  lines.push('');
  lines.push(
    'As per Section 16(2) of the CGST Act, valid reporting in GSTR-1 is mandatory for credit eligibility. Under statutory rules: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
  );
  lines.push(
    'Delayed filing or non-reconciliation may attract Interest under Section 50 and lead to ITC reversal under Rule 37A.'
  );
  lines.push('');
  lines.push(
    'Request you to kindly verify these invoices in your records, include them in your GSTR-1 / IFF filing, or furnish the appropriate credit/debit note at the earliest.'
  );
  lines.push('');
  lines.push(`Regards,`);
  lines.push(`${ctx.clientName}`);

  return lines.join('\n');
}
