import { createHash } from 'node:crypto';
import { formatINR, toRupees } from '@/lib/money';
import { parseFp } from '@/lib/period';
import { getGstr3bRulesConfig } from './rules';
import type {
  Gstr3bComputedSummary,
  Gstr3bDiffRow,
  TaxHeadsPaise,
  TaxLiabilityRowPaise,
} from './types';

export const GSTR3B_WORKINGS_NOTICE =
  'Pre-Filing Workings Only — File Manually on gst.gov.in';
export const GSTR3B_STATUTORY_FOOTER =
  'Prepared by software. Verified and filed by a person.';

export interface Pmt06HeadRow {
  head: 'IGST' | 'CGST' | 'SGST' | 'Cess';
  taxPaise: number;
  estimatedInterestPaise: number;
  estimatedLateFeePaise: number;
  totalCashPaise: number;
  taxFormatted: string;
  estimatedInterestFormatted: string;
  estimatedLateFeeFormatted: string;
  totalCashFormatted: string;
}

export interface Pmt06TotalsRow {
  taxPaise: number;
  estimatedInterestPaise: number;
  estimatedLateFeePaise: number;
  totalCashPaise: number;
  taxFormatted: string;
  estimatedInterestFormatted: string;
  estimatedLateFeeFormatted: string;
  totalCashFormatted: string;
}

export interface Pmt06AmountsSheet {
  notice: string;
  clientName: string;
  clientGstin: string;
  period: string;
  periodLabel: string;
  disclaimer: string;
  rows: Pmt06HeadRow[];
  totals: Pmt06TotalsRow;
  totalCashPaise: number;
  totalCashFormatted: string;
  csv: string;
  payloadHash: string;
}

function assertIntegerPaise(value: number, label: string): bigint {
  if (!Number.isInteger(value)) {
    throw new TypeError(`${label} must be an integer paise value, got ${value}`);
  }
  return BigInt(value);
}

/**
 * Converts integer paise to a fixed 2-decimal rupee string using `toRupees`
 * strictly at the formatting boundary (zero floats in arithmetic).
 */
function formatPaiseDecimal(value: number, label = 'amount'): string {
  const paise = assertIntegerPaise(value, label);
  return toRupees(paise).toFixed(2);
}

function formatPaiseInr(value: number, label = 'amount'): string {
  const paise = assertIntegerPaise(value, label);
  return formatINR(paise, { showPaise: true });
}

function formatPeriodLabel(period: string): string {
  try {
    const parsed = parseFp(period);
    return `${parsed.monthName} ${parsed.year}`;
  } catch {
    return period;
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  let str = String(value);

  // Neutralize CSV formula injection (CWE-1236) while keeping pure numeric strings unprefixed
  if (/^[=+\-@\t\r]/.test(str)) {
    const isPureNumber = /^[+\-]?\d+(\.\d+)?$/.test(str.trim());
    if (!isPureNumber) {
      str = `'${str}`;
    }
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeSha256(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

function buildPmt06HeadRows(computed: Gstr3bComputedSummary): {
  rows: Pmt06HeadRow[];
  totals: Pmt06TotalsRow;
} {
  const heads: Array<{ label: Pmt06HeadRow['head']; key: keyof TaxHeadsPaise }> = [
    { label: 'IGST', key: 'igstPaise' },
    { label: 'CGST', key: 'cgstPaise' },
    { label: 'SGST', key: 'sgstPaise' },
    { label: 'Cess', key: 'cessPaise' },
  ];

  let totalTaxBig = BigInt(0);
  let totalInterestBig = BigInt(0);
  let totalLateFeeBig = BigInt(0);
  let totalCashBig = BigInt(0);

  const rows: Pmt06HeadRow[] = heads.map(({ label, key }) => {
    const taxBig = assertIntegerPaise(
      computed.setoffPlan.cashTaxPayablePaise[key],
      `cashTaxPayablePaise.${key}`
    );
    const interestBig = assertIntegerPaise(
      computed.setoffPlan.estimatedInterestPaise[key],
      `estimatedInterestPaise.${key}`
    );
    const lateFeeBig = assertIntegerPaise(
      computed.setoffPlan.estimatedLateFeePaise[key],
      `estimatedLateFeePaise.${key}`
    );
    const headTotalBig = taxBig + interestBig + lateFeeBig;

    totalTaxBig += taxBig;
    totalInterestBig += interestBig;
    totalLateFeeBig += lateFeeBig;
    totalCashBig += headTotalBig;

    const taxPaise = Number(taxBig);
    const estimatedInterestPaise = Number(interestBig);
    const estimatedLateFeePaise = Number(lateFeeBig);
    const totalCashPaise = Number(headTotalBig);

    return {
      head: label,
      taxPaise,
      estimatedInterestPaise,
      estimatedLateFeePaise,
      totalCashPaise,
      taxFormatted: formatINR(taxBig, { showPaise: true }),
      estimatedInterestFormatted: formatINR(interestBig, { showPaise: true }),
      estimatedLateFeeFormatted: formatINR(lateFeeBig, { showPaise: true }),
      totalCashFormatted: formatINR(headTotalBig, { showPaise: true }),
    };
  });

  const totals: Pmt06TotalsRow = {
    taxPaise: Number(totalTaxBig),
    estimatedInterestPaise: Number(totalInterestBig),
    estimatedLateFeePaise: Number(totalLateFeeBig),
    totalCashPaise: Number(totalCashBig),
    taxFormatted: formatINR(totalTaxBig, { showPaise: true }),
    estimatedInterestFormatted: formatINR(totalInterestBig, { showPaise: true }),
    estimatedLateFeeFormatted: formatINR(totalLateFeeBig, { showPaise: true }),
    totalCashFormatted: formatINR(totalCashBig, { showPaise: true }),
  };

  return { rows, totals };
}

/**
 * Builds the structured PMT-06 challan breakdown (`Tax`, `Estimated Interest`,
 * `Estimated Late Fee`, `Total Cash` per IGST/CGST/SGST/Cess in integer paise
 * plus formatted INR strings) and a clean CSV export.
 */
export function buildPmt06AmountsSheet(
  computed: Gstr3bComputedSummary,
  clientName: string,
  clientGstin: string
): Pmt06AmountsSheet {
  const cfg = getGstr3bRulesConfig();
  const periodLabel = formatPeriodLabel(computed.period);
  const disclaimer =
    computed.estimate.disclaimer || cfg.rules.interest.estimate_disclaimer;
  const { rows, totals } = buildPmt06HeadRows(computed);

  const lines: string[] = [
    csvRow([GSTR3B_WORKINGS_NOTICE]),
    csvRow(['Client Name', clientName, 'Client GSTIN', clientGstin]),
    csvRow(['Return Period', `${periodLabel} (${computed.period})`, 'Rules Version', cfg.schema_version]),
    csvRow(['Estimate Disclaimer', disclaimer]),
    '',
    csvRow([
      'Tax Head',
      'Tax Cash Payable (INR)',
      'Estimated Interest (INR)',
      'Estimated Late Fee (INR)',
      'Total Cash PMT-06 (INR)',
      'Tax Cash (Paise)',
      'Estimated Interest (Paise)',
      'Estimated Late Fee (Paise)',
      'Total Cash (Paise)',
    ]),
    ...rows.map((r) =>
      csvRow([
        r.head,
        formatPaiseDecimal(r.taxPaise, `${r.head}.taxPaise`),
        formatPaiseDecimal(r.estimatedInterestPaise, `${r.head}.estimatedInterestPaise`),
        formatPaiseDecimal(r.estimatedLateFeePaise, `${r.head}.estimatedLateFeePaise`),
        formatPaiseDecimal(r.totalCashPaise, `${r.head}.totalCashPaise`),
        r.taxPaise,
        r.estimatedInterestPaise,
        r.estimatedLateFeePaise,
        r.totalCashPaise,
      ])
    ),
    csvRow([
      'TOTAL',
      formatPaiseDecimal(totals.taxPaise, 'totals.taxPaise'),
      formatPaiseDecimal(totals.estimatedInterestPaise, 'totals.estimatedInterestPaise'),
      formatPaiseDecimal(totals.estimatedLateFeePaise, 'totals.estimatedLateFeePaise'),
      formatPaiseDecimal(totals.totalCashPaise, 'totals.totalCashPaise'),
      totals.taxPaise,
      totals.estimatedInterestPaise,
      totals.estimatedLateFeePaise,
      totals.totalCashPaise,
    ]),
    '',
    csvRow([GSTR3B_STATUTORY_FOOTER]),
  ];

  const csv = lines.join('\r\n');
  const payloadHash = computeSha256({
    clientName,
    clientGstin,
    period: computed.period,
    rows: rows.map((r) => ({
      head: r.head,
      taxPaise: r.taxPaise,
      estimatedInterestPaise: r.estimatedInterestPaise,
      estimatedLateFeePaise: r.estimatedLateFeePaise,
      totalCashPaise: r.totalCashPaise,
    })),
    totals: {
      taxPaise: totals.taxPaise,
      estimatedInterestPaise: totals.estimatedInterestPaise,
      estimatedLateFeePaise: totals.estimatedLateFeePaise,
      totalCashPaise: totals.totalCashPaise,
    },
  });

  return {
    notice: GSTR3B_WORKINGS_NOTICE,
    clientName,
    clientGstin,
    period: computed.period,
    periodLabel,
    disclaimer,
    rows,
    totals,
    totalCashPaise: totals.totalCashPaise,
    totalCashFormatted: totals.totalCashFormatted,
    csv,
    payloadHash,
  };
}

function table31RowToCsv(
  code: string,
  description: string,
  row: TaxLiabilityRowPaise
): string {
  return csvRow([
    code,
    description,
    formatPaiseDecimal(row.taxableValuePaise, `${code}.taxableValuePaise`),
    formatPaiseDecimal(row.igstPaise, `${code}.igstPaise`),
    formatPaiseDecimal(row.cgstPaise, `${code}.cgstPaise`),
    formatPaiseDecimal(row.sgstPaise, `${code}.sgstPaise`),
    formatPaiseDecimal(row.cessPaise, `${code}.cessPaise`),
  ]);
}

function taxHeadsRowToCsv(
  code: string,
  description: string,
  row: TaxHeadsPaise
): string {
  return csvRow([
    code,
    description,
    formatPaiseDecimal(row.igstPaise, `${code}.igstPaise`),
    formatPaiseDecimal(row.cgstPaise, `${code}.cgstPaise`),
    formatPaiseDecimal(row.sgstPaise, `${code}.sgstPaise`),
    formatPaiseDecimal(row.cessPaise, `${code}.cessPaise`),
  ]);
}

/**
 * Generates a clean pre-filing GSTR-3B workings CSV (all monetary values formatted
 * from integer paise via `toRupees` strictly at the formatting boundary).
 * Intentionally NEVER produces a fileable GSTN GSTR-3B JSON payload.
 */
export function buildGstr3bWorkingsCsv(
  computed: Gstr3bComputedSummary,
  diffs: Gstr3bDiffRow[],
  clientName: string,
  clientGstin: string
): string {
  const cfg = getGstr3bRulesConfig();
  const periodLabel = formatPeriodLabel(computed.period);
  const pmt06 = buildPmt06AmountsSheet(computed, clientName, clientGstin);

  const lines: string[] = [
    csvRow([GSTR3B_WORKINGS_NOTICE]),
    csvRow(['Client Name', clientName, 'Client GSTIN', clientGstin]),
    csvRow(['Return Period', `${periodLabel} (${computed.period})`, 'Rules Schema', cfg.schema_version]),
    csvRow(['Lock Advisory', cfg.rules.lock_flags.note]),
    '',
    csvRow(['TABLE 3.1 - OUTWARD SUPPLIES AND INWARD SUPPLIES LIABLE TO REVERSE CHARGE']),
    csvRow(['Section', 'Nature of Supplies', 'Taxable Value (INR)', 'IGST (INR)', 'CGST (INR)', 'SGST (INR)', 'Cess (INR)']),
    table31RowToCsv('3.1(a)', 'Outward taxable supplies (other than zero rated, nil rated and exempted)', computed.table31.outwardTaxable31a),
    table31RowToCsv('3.1(b)', 'Outward taxable supplies (zero rated)', computed.table31.zeroRated31b),
    table31RowToCsv('3.1(c)', 'Other outward supplies (Nil rated, exempted)', computed.table31.nilExempt31c),
    table31RowToCsv('3.1(d)', 'Inward supplies (liable to reverse charge)', computed.table31.inwardRcm31d),
    table31RowToCsv('3.1(e)', 'Non-GST outward supplies', computed.table31.nonGst31e),
    '',
    csvRow(['TABLE 3.2 - INTER-STATE SUPPLIES TO UNREGISTERED / COMPOSITION / UIN']),
  ];

  if (computed.table32.length === 0) {
    lines.push(csvRow(['None', 'No Table 3.2 inter-state supplies']));
  } else {
    lines.push(
      csvRow([
        'POS Code',
        'Place of Supply',
        'Unregistered Taxable (INR)',
        'Unregistered IGST (INR)',
        'Composition Taxable (INR)',
        'Composition IGST (INR)',
        'UIN Taxable (INR)',
        'UIN IGST (INR)',
      ])
    );
    for (const row of computed.table32) {
      lines.push(
        csvRow([
          row.placeOfSupply,
          row.placeOfSupplyName,
          formatPaiseDecimal(row.unregisteredTaxablePaise, 'table32.unregisteredTaxablePaise'),
          formatPaiseDecimal(row.unregisteredIgstPaise, 'table32.unregisteredIgstPaise'),
          formatPaiseDecimal(row.compositionTaxablePaise, 'table32.compositionTaxablePaise'),
          formatPaiseDecimal(row.compositionIgstPaise, 'table32.compositionIgstPaise'),
          formatPaiseDecimal(row.uinTaxablePaise, 'table32.uinTaxablePaise'),
          formatPaiseDecimal(row.uinIgstPaise, 'table32.uinIgstPaise'),
        ])
      );
    }
  }

  lines.push(
    '',
    csvRow(['TABLE 4 - ELIGIBLE ITC (FROM GSTR-2B / IMS)']),
    csvRow(['Section', 'Details', 'IGST (INR)', 'CGST (INR)', 'SGST (INR)', 'Cess (INR)']),
    taxHeadsRowToCsv('4(A)(1)', 'Import of goods', computed.table4.itc4A1ImportGoods),
    taxHeadsRowToCsv('4(A)(2)', 'Import of services', computed.table4.itc4A2ImportServices),
    taxHeadsRowToCsv('4(A)(3)', 'Inward supplies liable to reverse charge', computed.table4.itc4A3InwardRcm),
    taxHeadsRowToCsv('4(A)(4)', 'Inward supplies from ISD', computed.table4.itc4A4Isd),
    taxHeadsRowToCsv('4(A)(5)', 'All other ITC', computed.table4.itc4A5AllOther),
    taxHeadsRowToCsv('4(B)(1)', 'ITC Reversed (Rules 38/42/43)', computed.table4.itc4B1Rule38_42_43),
    taxHeadsRowToCsv('4(B)(2)', 'ITC Reversed (Others)', computed.table4.itc4B2Others),
    taxHeadsRowToCsv('4(C)', 'Net ITC Available = 4(A) - 4(B)', computed.table4.itc4CNet),
    taxHeadsRowToCsv('4(D)(1)', 'Ineligible ITC (Section 17(5))', computed.table4.itc4D1Sec17_5),
    taxHeadsRowToCsv('4(D)(2)', 'Ineligible ITC (Others)', computed.table4.itc4D2Others),
    '',
    csvRow(['ITC SET-OFF PLAN', cfg.rules.itc_setoff_order.citation]),
    csvRow([
      'Liability Head',
      'Gross Liability (INR)',
      'Paid via IGST Credit (INR)',
      'Paid via CGST Credit (INR)',
      'Paid via SGST Credit (INR)',
      'Paid via Cess Credit (INR)',
      'RCM Cash Liability (INR)',
      'Cash Tax Payable (INR)',
    ]),
    ...computed.setoffPlan.allocations.map((a) =>
      csvRow([
        a.liabilityHead.toUpperCase(),
        formatPaiseDecimal(a.grossLiabilityPaise, `${a.liabilityHead}.grossLiabilityPaise`),
        formatPaiseDecimal(a.paidViaIgstCreditPaise, `${a.liabilityHead}.paidViaIgstCreditPaise`),
        formatPaiseDecimal(a.paidViaCgstCreditPaise, `${a.liabilityHead}.paidViaCgstCreditPaise`),
        formatPaiseDecimal(a.paidViaSgstCreditPaise, `${a.liabilityHead}.paidViaSgstCreditPaise`),
        formatPaiseDecimal(a.paidViaCessCreditPaise, `${a.liabilityHead}.paidViaCessCreditPaise`),
        formatPaiseDecimal(a.rcmCashLiabilityPaise, `${a.liabilityHead}.rcmCashLiabilityPaise`),
        formatPaiseDecimal(a.cashPayableTaxPaise, `${a.liabilityHead}.cashPayableTaxPaise`),
      ])
    ),
    '',
    csvRow(['PMT-06 CHALLAN AMOUNTS SUMMARY', pmt06.disclaimer]),
    csvRow(['Tax Head', 'Tax (INR)', 'Estimated Interest (INR)', 'Estimated Late Fee (INR)', 'Total Cash (INR)']),
    ...pmt06.rows.map((r) =>
      csvRow([
        r.head,
        formatPaiseDecimal(r.taxPaise, `${r.head}.taxPaise`),
        formatPaiseDecimal(r.estimatedInterestPaise, `${r.head}.estimatedInterestPaise`),
        formatPaiseDecimal(r.estimatedLateFeePaise, `${r.head}.estimatedLateFeePaise`),
        formatPaiseDecimal(r.totalCashPaise, `${r.head}.totalCashPaise`),
      ])
    ),
    csvRow([
      'TOTAL',
      formatPaiseDecimal(pmt06.totals.taxPaise, 'totals.taxPaise'),
      formatPaiseDecimal(pmt06.totals.estimatedInterestPaise, 'totals.estimatedInterestPaise'),
      formatPaiseDecimal(pmt06.totals.estimatedLateFeePaise, 'totals.estimatedLateFeePaise'),
      formatPaiseDecimal(pmt06.totals.totalCashPaise, 'totals.totalCashPaise'),
    ]),
    '',
    csvRow(['PORTAL VS GST SAATHI DIFFERENCES']),
    csvRow(['Table Ref', 'Category', 'Saathi (INR)', 'Portal (INR)', 'Delta (INR)', 'Explanation Code', 'Detail', 'Resolved', 'Resolution Note'])
  );

  if (diffs.length === 0) {
    lines.push(csvRow(['None', 'No portal differences recorded', '0.00', '0.00', '0.00', 'NONE', '', 'YES', '']));
  } else {
    for (const d of diffs) {
      lines.push(
        csvRow([
          d.tableRef,
          d.category,
          formatPaiseDecimal(d.ourPaise, `${d.tableRef}.ourPaise`),
          formatPaiseDecimal(d.portalPaise, `${d.tableRef}.portalPaise`),
          formatPaiseDecimal(d.deltaPaise, `${d.tableRef}.deltaPaise`),
          d.explanationCode,
          d.explanationDetail ?? '',
          d.resolved ? 'YES' : 'NO',
          d.resolutionNote ?? '',
        ])
      );
    }
  }

  if (computed.blockers.length > 0) {
    lines.push(
      '',
      csvRow(['PRE-FILING CHECKS & FLAGS']),
      csvRow(['Severity', 'Code', 'Table Ref', 'Message', 'Citation']),
      ...computed.blockers.map((b) =>
        csvRow([b.severity, b.code, b.tableRef ?? '', b.message, b.citation ?? ''])
      )
    );
  }

  lines.push('', csvRow([GSTR3B_STATUTORY_FOOTER]));

  return lines.join('\r\n');
}

function renderTable31HtmlRow(
  code: string,
  description: string,
  row: TaxLiabilityRowPaise
): string {
  return `<tr>
    <td><code>${escapeHtml(code)}</code></td>
    <td>${escapeHtml(description)}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.taxableValuePaise, `${code}.taxableValuePaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.igstPaise, `${code}.igstPaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.cgstPaise, `${code}.cgstPaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.sgstPaise, `${code}.sgstPaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.cessPaise, `${code}.cessPaise`))}</td>
  </tr>`;
}

function renderTaxHeadsHtmlRow(
  code: string,
  description: string,
  row: TaxHeadsPaise,
  isHighlight = false
): string {
  return `<tr class="${isHighlight ? 'highlight-row' : ''}">
    <td><code>${escapeHtml(code)}</code></td>
    <td>${escapeHtml(description)}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.igstPaise, `${code}.igstPaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.cgstPaise, `${code}.cgstPaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.sgstPaise, `${code}.sgstPaise`))}</td>
    <td class="num">${escapeHtml(formatPaiseInr(row.cessPaise, `${code}.cessPaise`))}</td>
  </tr>`;
}

/**
 * Generates a printable light-theme HTML workings & PMT-06 summary sheet
 * clearly marked "Pre-Filing Workings Only — File Manually on gst.gov.in".
 */
export function buildGstr3bWorkingsHtml(
  computed: Gstr3bComputedSummary,
  diffs: Gstr3bDiffRow[],
  clientName: string,
  clientGstin: string
): string {
  const cfg = getGstr3bRulesConfig();
  const periodLabel = formatPeriodLabel(computed.period);
  const pmt06 = buildPmt06AmountsSheet(computed, clientName, clientGstin);
  const lockFlags = cfg.rules.lock_flags;

  const table32Html =
    computed.table32.length === 0
      ? '<p class="muted-note">No inter-state supplies to unregistered, composition, or UIN persons in this period.</p>'
      : `<table>
          <thead>
            <tr>
              <th>Place of Supply</th>
              <th class="num">Unreg Taxable</th>
              <th class="num">Unreg IGST</th>
              <th class="num">Comp Taxable</th>
              <th class="num">Comp IGST</th>
              <th class="num">UIN Taxable</th>
              <th class="num">UIN IGST</th>
            </tr>
          </thead>
          <tbody>
            ${computed.table32
              .map(
                (r) => `<tr>
                  <td>${escapeHtml(r.placeOfSupply)} — ${escapeHtml(r.placeOfSupplyName)}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(r.unregisteredTaxablePaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(r.unregisteredIgstPaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(r.compositionTaxablePaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(r.compositionIgstPaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(r.uinTaxablePaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(r.uinIgstPaise))}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

  const diffsHtml =
    diffs.length === 0
      ? '<p class="muted-note">No portal auto-populated differences recorded.</p>'
      : `<table>
          <thead>
            <tr>
              <th>Table Ref</th>
              <th>Category</th>
              <th class="num">GST Saathi</th>
              <th class="num">Portal</th>
              <th class="num">Delta</th>
              <th>Explanation</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${diffs
              .map(
                (d) => `<tr>
                  <td><code>${escapeHtml(d.tableRef)}</code></td>
                  <td>${escapeHtml(d.category)}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(d.ourPaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(d.portalPaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(d.deltaPaise))}</td>
                  <td>${escapeHtml(d.explanationDetail || d.explanationCode)}</td>
                  <td><span class="pill ${d.resolved ? 'pill-ok' : 'pill-warn'}">${d.resolved ? 'Resolved' : 'Unresolved'}</span></td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

  const blockersHtml =
    computed.blockers.length === 0
      ? '<p class="muted-note">No pre-filing blockers or warnings flagged.</p>'
      : `<ul class="flags-list">
          ${computed.blockers
            .map(
              (b) => `<li class="flag-item ${b.severity === 'blocking' ? 'flag-blocking' : 'flag-warning'}">
                <strong>[${escapeHtml(b.severity.toUpperCase())}] ${escapeHtml(b.code)}</strong>
                ${b.tableRef ? `<span>(Table ${escapeHtml(b.tableRef)})</span>` : ''}
                — ${escapeHtml(b.message)}
                ${b.citation ? `<div class="citation">${escapeHtml(b.citation)}</div>` : ''}
              </li>`
            )
            .join('')}
        </ul>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>${escapeHtml(GSTR3B_WORKINGS_NOTICE)} — ${escapeHtml(clientName)} (${escapeHtml(periodLabel)})</title>
  <style>
    :root {
      color-scheme: light;
      --bg: rgb(255, 255, 255);
      --surface: rgb(248, 250, 252);
      --ink: rgb(15, 23, 42);
      --muted: rgb(71, 85, 105);
      --border: rgb(203, 213, 225);
      --accent: rgb(29, 78, 216);
      --accent-soft: rgb(239, 246, 255);
      --warn-bg: rgb(254, 243, 199);
      --warn-ink: rgb(146, 64, 14);
      --ok-bg: rgb(220, 252, 231);
      --ok-ink: rgb(22, 101, 52);
      --danger-bg: rgb(254, 226, 226);
      --danger-ink: rgb(153, 27, 27);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      color: var(--ink);
      background-color: var(--bg);
      padding: 24px;
      max-width: 1080px;
      margin: 0 auto;
    }
    .notice-banner {
      background-color: var(--warn-bg);
      color: var(--warn-ink);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 12px 16px;
      font-weight: 700;
      text-align: center;
      margin-bottom: 18px;
      font-size: 14px;
    }
    .header-card {
      background-color: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }
    .header-card h1 { font-size: 18px; margin-bottom: 4px; }
    .meta { color: var(--muted); font-size: 12px; }
    section { margin-bottom: 22px; break-inside: avoid; }
    h2 {
      font-size: 14px;
      font-weight: 700;
      padding-bottom: 6px;
      border-bottom: 2px solid var(--border);
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid var(--border); padding: 7px 9px; text-align: left; vertical-align: top; }
    th { background-color: var(--surface); font-weight: 600; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    tr.highlight-row td { background-color: var(--accent-soft); font-weight: 700; }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
    }
    .pill-ok { background-color: var(--ok-bg); color: var(--ok-ink); }
    .pill-warn { background-color: var(--warn-bg); color: var(--warn-ink); }
    .pill-info { background-color: var(--accent-soft); color: var(--accent); }
    .muted-note { color: var(--muted); font-size: 12px; padding: 8px 0; }
    .disclaimer {
      margin-top: 8px;
      padding: 8px 12px;
      background-color: var(--surface);
      border-left: 3px solid var(--accent);
      font-size: 12px;
      color: var(--muted);
    }
    .flags-list { list-style: none; display: grid; gap: 8px; }
    .flag-item { padding: 8px 12px; border-radius: 6px; border: 1px solid var(--border); font-size: 12px; }
    .flag-blocking { background-color: var(--danger-bg); color: var(--danger-ink); }
    .flag-warning { background-color: var(--warn-bg); color: var(--warn-ink); }
    .citation { margin-top: 2px; font-size: 11px; opacity: 0.9; }
    footer {
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: var(--muted);
    }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="notice-banner">${escapeHtml(GSTR3B_WORKINGS_NOTICE)}</div>

  <div class="header-card">
    <div>
      <h1>GSTR-3B Pre-Filing Workings &amp; PMT-06 Summary</h1>
      <div class="meta">Client: <strong>${escapeHtml(clientName)}</strong> | GSTIN: <code>${escapeHtml(clientGstin)}</code></div>
    </div>
    <div style="text-align: right;">
      <div><strong>Period:</strong> ${escapeHtml(periodLabel)} (<code>${escapeHtml(computed.period)}</code>)</div>
      <div class="meta">Rules Schema: ${escapeHtml(cfg.schema_version)} | PMT-06 Hash: <code>${escapeHtml(pmt06.payloadHash.slice(0, 12))}</code></div>
    </div>
  </div>

  <section>
    <h2>
      <span>Table 3.1 — Outward Supplies &amp; Inward RCM Supplies</span>
      <span class="pill pill-info">${lockFlags.table_3_1_locked ? 'Portal Auto-Populated / Locked' : 'Editable'}</span>
    </h2>
    <table>
      <thead>
        <tr>
          <th>Sec</th>
          <th>Nature of Supplies</th>
          <th class="num">Taxable Value</th>
          <th class="num">IGST</th>
          <th class="num">CGST</th>
          <th class="num">SGST</th>
          <th class="num">Cess</th>
        </tr>
      </thead>
      <tbody>
        ${renderTable31HtmlRow('3.1(a)', 'Outward taxable supplies (other than zero rated, nil rated and exempted)', computed.table31.outwardTaxable31a)}
        ${renderTable31HtmlRow('3.1(b)', 'Outward taxable supplies (zero rated)', computed.table31.zeroRated31b)}
        ${renderTable31HtmlRow('3.1(c)', 'Other outward supplies (Nil rated, exempted)', computed.table31.nilExempt31c)}
        ${renderTable31HtmlRow('3.1(d)', 'Inward supplies (liable to reverse charge)', computed.table31.inwardRcm31d)}
        ${renderTable31HtmlRow('3.1(e)', 'Non-GST outward supplies', computed.table31.nonGst31e)}
      </tbody>
    </table>
    <div class="disclaimer">${escapeHtml(lockFlags.note)}</div>
  </section>

  <section>
    <h2>
      <span>Table 3.2 — Inter-State Supplies to Unregistered / Composition / UIN</span>
      <span class="pill pill-info">${lockFlags.table_3_2_locked ? 'Portal Auto-Populated / Locked' : 'Editable'}</span>
    </h2>
    ${table32Html}
  </section>

  <section>
    <h2>
      <span>Table 4 — Eligible ITC (Auto-Populated from GSTR-2B / IMS)</span>
      <span class="pill pill-ok">Accepted: ${computed.itcAtRisk.acceptedCount} | Pending: ${computed.itcAtRisk.pendingCount} | Rejected: ${computed.itcAtRisk.rejectedCount}</span>
    </h2>
    <table>
      <thead>
        <tr>
          <th>Sec</th>
          <th>Details</th>
          <th class="num">IGST</th>
          <th class="num">CGST</th>
          <th class="num">SGST</th>
          <th class="num">Cess</th>
        </tr>
      </thead>
      <tbody>
        ${renderTaxHeadsHtmlRow('4(A)(1)', 'Import of goods', computed.table4.itc4A1ImportGoods)}
        ${renderTaxHeadsHtmlRow('4(A)(2)', 'Import of services', computed.table4.itc4A2ImportServices)}
        ${renderTaxHeadsHtmlRow('4(A)(3)', 'Inward supplies liable to reverse charge', computed.table4.itc4A3InwardRcm)}
        ${renderTaxHeadsHtmlRow('4(A)(4)', 'Inward supplies from ISD', computed.table4.itc4A4Isd)}
        ${renderTaxHeadsHtmlRow('4(A)(5)', 'All other ITC', computed.table4.itc4A5AllOther)}
        ${renderTaxHeadsHtmlRow('4(B)(1)', 'ITC Reversed (Rules 38/42/43)', computed.table4.itc4B1Rule38_42_43)}
        ${renderTaxHeadsHtmlRow('4(B)(2)', 'ITC Reversed (Others)', computed.table4.itc4B2Others)}
        ${renderTaxHeadsHtmlRow('4(C)', 'Net ITC Available = 4(A) - 4(B)', computed.table4.itc4CNet, true)}
        ${renderTaxHeadsHtmlRow('4(D)(1)', 'Ineligible ITC (Section 17(5))', computed.table4.itc4D1Sec17_5)}
        ${renderTaxHeadsHtmlRow('4(D)(2)', 'Ineligible ITC (Others)', computed.table4.itc4D2Others)}
      </tbody>
    </table>
  </section>

  <section>
    <h2><span>ITC Set-Off Plan (${escapeHtml(cfg.rules.itc_setoff_order.citation)})</span></h2>
    <table>
      <thead>
        <tr>
          <th>Liability Head</th>
          <th class="num">Gross Liability</th>
          <th class="num">IGST Credit</th>
          <th class="num">CGST Credit</th>
          <th class="num">SGST Credit</th>
          <th class="num">Cess Credit</th>
          <th class="num">RCM Cash</th>
          <th class="num">Cash Tax Payable</th>
        </tr>
      </thead>
      <tbody>
        ${computed.setoffPlan.allocations
          .map(
            (a) => `<tr>
              <td><strong>${escapeHtml(a.liabilityHead.toUpperCase())}</strong></td>
              <td class="num">${escapeHtml(formatPaiseInr(a.grossLiabilityPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(a.paidViaIgstCreditPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(a.paidViaCgstCreditPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(a.paidViaSgstCreditPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(a.paidViaCessCreditPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(a.rcmCashLiabilityPaise))}</td>
              <td class="num"><strong>${escapeHtml(formatPaiseInr(a.cashPayableTaxPaise))}</strong></td>
            </tr>`
          )
          .join('')}
      </tbody>
    </table>
  </section>

  <section>
    <h2><span>PMT-06 Challan Payment Summary</span></h2>
    <table>
      <thead>
        <tr>
          <th>Tax Head</th>
          <th class="num">Tax Cash</th>
          <th class="num">Estimated Interest</th>
          <th class="num">Estimated Late Fee</th>
          <th class="num">Total Cash Payable</th>
        </tr>
      </thead>
      <tbody>
        ${pmt06.rows
          .map(
            (r) => `<tr>
              <td><strong>${escapeHtml(r.head)}</strong></td>
              <td class="num">${escapeHtml(r.taxFormatted)}</td>
              <td class="num">${escapeHtml(r.estimatedInterestFormatted)}</td>
              <td class="num">${escapeHtml(r.estimatedLateFeeFormatted)}</td>
              <td class="num"><strong>${escapeHtml(r.totalCashFormatted)}</strong></td>
            </tr>`
          )
          .join('')}
        <tr class="highlight-row">
          <td>TOTAL PMT-06 CHALLAN</td>
          <td class="num">${escapeHtml(pmt06.totals.taxFormatted)}</td>
          <td class="num">${escapeHtml(pmt06.totals.estimatedInterestFormatted)}</td>
          <td class="num">${escapeHtml(pmt06.totals.estimatedLateFeeFormatted)}</td>
          <td class="num">${escapeHtml(pmt06.totals.totalCashFormatted)}</td>
        </tr>
      </tbody>
    </table>
    <div class="disclaimer">${escapeHtml(pmt06.disclaimer)}</div>
  </section>

  <section>
    <h2><span>Portal Auto-Populated vs GST Saathi Differences</span></h2>
    ${diffsHtml}
  </section>

  <section>
    <h2><span>Pre-Filing Checks &amp; Blockers</span></h2>
    ${blockersHtml}
  </section>

  <footer>
    <span>${escapeHtml(GSTR3B_STATUTORY_FOOTER)}</span>
    <span>${escapeHtml(GSTR3B_WORKINGS_NOTICE)}</span>
  </footer>
</body>
</html>`;
}
