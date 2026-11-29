import { createHash } from 'node:crypto';
import { formatINR } from '../money';
import { parseFp } from '../period';

// =============================================================================
// Interfaces & Types
// =============================================================================

export interface ReconTaxBreakdown {
  igst: number | bigint;
  cgst: number | bigint;
  sgst: number | bigint;
  cess?: number | bigint;
  total?: number | bigint;
}

export interface ReconImsAccepted {
  count: number;
  taxableValue: number | bigint;
  taxCreditClaimed: number | bigint;
}

export interface ReconImsPending {
  count: number;
  taxableValue: number | bigint;
  taxCreditDeferred: number | bigint;
  reasons?: string[] | string;
}

export interface ReconImsRejected {
  count: number;
  taxableValue: number | bigint;
  reasons?: string[] | string;
  taxCreditLost?: number | bigint;
}

export interface ReconSummaryDecisions {
  accepted: ReconImsAccepted;
  pending: ReconImsPending;
  rejected: ReconImsRejected;
}

export interface ReconSummaryItem {
  id?: string;
  invoiceNo?: string;
  invoiceDate?: string;
  supplierGstin?: string;
  supplierName?: string;
  taxableValue?: number | bigint;
  taxAmount?: number | bigint;
  status?: string;
  imsSuggestion?: string;
  userDecision?: string;
  itcAtRisk?: number | bigint;
  notes?: string;
}

export interface ReconSummarySignOff {
  approverName: string;
  approverId?: string;
  designation?: string;
  membershipNo?: string;
  approvalTimestamp?: string | Date;
  notes?: string;
}

export interface ReconSummaryInput {
  firmName: string;
  clientName: string;
  clientGstin: string;
  returnPeriodFp: string; // "MMYYYY" e.g. "042026"
  runId: string;
  generatedAt?: string | Date;

  // Executive Summary / KPI Data
  totalInwardInvoices: number;
  totalInwardValue: number | bigint;
  totalTax: ReconTaxBreakdown;
  matchedCount: number;
  matchedAmount: number | bigint;
  missingInBooksCount: number;
  missingInBooksAmount?: number | bigint;
  missingIn2bCount: number;
  missingIn2bAmount?: number | bigint;
  totalItcAtRisk: number | bigint;

  // Decisions & IMS Breakdown
  decisions: ReconSummaryDecisions;

  // Optional itemized exceptions or sample items
  items?: ReconSummaryItem[];

  // Sign-off
  signOff?: ReconSummarySignOff;
  approverName?: string;
  approverId?: string;
  approvalTimestamp?: string | Date;
  clientNotes?: string;
}

export interface ReconSummaryOutput {
  html: string;
  payloadHash: string;
}

// =============================================================================
// Sanitization & Formatting Helpers
// =============================================================================

/**
 * Strictly escapes untrusted user and OCR inputs to prevent HTML injection and XSS.
 */
export function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats a financial amount in Indian numbering format with paise precision (e.g. ₹52,200.00).
 */
export function formatAmount(val: number | bigint | undefined | null): string {
  if (val === undefined || val === null) {
    return formatINR(0, { showPaise: true });
  }
  return formatINR(val, { showPaise: true });
}

/**
 * Formats a 6-digit return period (MMYYYY) into human-readable Month YYYY (e.g. "April 2026").
 */
export function formatReturnPeriod(fp: string): string {
  try {
    const clean = String(fp).trim();
    if (/^\d{6}$/.test(clean)) {
      const parsed = parseFp(clean);
      return `${parsed.monthName} ${parsed.year}`;
    }
    const match = clean.match(/^(\d{2})[-/](\d{4})$/);
    if (match) {
      const parsed = parseFp(`${match[1]}${match[2]}`);
      return `${parsed.monthName} ${parsed.year}`;
    }
    return clean;
  } catch {
    return String(fp);
  }
}

/**
 * Formats a timestamp into deterministic UTC and IST strings.
 */
export function formatTimestamps(inputDate?: string | Date): { utc: string; ist: string; iso: string } {
  const d = inputDate ? new Date(inputDate) : new Date();
  const iso = d.toISOString();

  const utcYear = d.getUTCFullYear();
  const utcMonth = String(d.getUTCMonth() + 1).padStart(2, '0');
  const utcDay = String(d.getUTCDate()).padStart(2, '0');
  const utcHours = String(d.getUTCHours()).padStart(2, '0');
  const utcMinutes = String(d.getUTCMinutes()).padStart(2, '0');
  const utcSeconds = String(d.getUTCSeconds()).padStart(2, '0');
  const utc = `${utcYear}-${utcMonth}-${utcDay} ${utcHours}:${utcMinutes}:${utcSeconds} UTC`;

  // Indian Standard Time (IST) = UTC + 5:30
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(d.getTime() + istOffsetMs);
  const istYear = istDate.getUTCFullYear();
  const istMonth = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const istDay = String(istDate.getUTCDate()).padStart(2, '0');
  const istHours = String(istDate.getUTCHours()).padStart(2, '0');
  const istMinutes = String(istDate.getUTCMinutes()).padStart(2, '0');
  const istSeconds = String(istDate.getUTCSeconds()).padStart(2, '0');
  const ist = `${istYear}-${istMonth}-${istDay} ${istHours}:${istMinutes}:${istSeconds} IST`;

  return { utc, ist, iso };
}

// =============================================================================
// Cryptographic Canonical Payload Hashing
// =============================================================================

/**
 * Normalizes an object into a canonical form with keys sorted recursively
 * for bit-for-bit deterministic SHA-256 hash generation.
 */
export function canonicalizePayload(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') {
    if (typeof obj === 'bigint') {
      return obj.toString();
    }
    return obj;
  }

  if (obj instanceof Date) {
    return obj.toISOString();
  }

  if (Array.isArray(obj)) {
    return obj.map(canonicalizePayload);
  }

  const sortedKeys = Object.keys(obj as Record<string, unknown>).sort();
  const result: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    const val = (obj as Record<string, unknown>)[key];
    if (val !== undefined) {
      result[key] = canonicalizePayload(val);
    }
  }
  return result;
}

/**
 * Computes deterministic SHA-256 hash of the canonical JSON payload.
 */
export function computeCanonicalPayloadHash(data: ReconSummaryInput): string {
  const canonicalObj = canonicalizePayload(data);
  const canonicalJson = JSON.stringify(canonicalObj);
  return createHash('sha256').update(canonicalJson, 'utf8').digest('hex');
}

// =============================================================================
// HTML Summary Generator
// =============================================================================

/**
 * Generates a self-contained, printable HTML document for GST inward reconciliation
 * and statutory Invoice Management System (IMS) classification.
 *
 * Adheres strictly to statutory wording rules:
 * - "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 * - "Interest under Section 50" (zero fixed percentage claims).
 * - Mandatory footer: "Prepared by software. Verified and filed by a person."
 */
export function generateReconSummaryHtml(data: ReconSummaryInput): ReconSummaryOutput {
  const payloadHash = computeCanonicalPayloadHash(data);

  const firmName = escapeHtml(data.firmName || 'Tax Consultancy Services');
  const clientName = escapeHtml(data.clientName || 'Client Business');
  const clientGstin = escapeHtml(data.clientGstin || 'Unspecified');
  const returnPeriodFp = escapeHtml(data.returnPeriodFp || '');
  const returnPeriodFormatted = escapeHtml(formatReturnPeriod(data.returnPeriodFp));
  const runId = escapeHtml(data.runId || 'N/A');

  const timestamps = formatTimestamps(data.generatedAt);

  // Totals & Taxes
  const totalInwardInvoices = data.totalInwardInvoices ?? 0;
  const totalInwardValueFormatted = formatAmount(data.totalInwardValue);

  const igst = data.totalTax?.igst ?? 0;
  const cgst = data.totalTax?.cgst ?? 0;
  const sgst = data.totalTax?.sgst ?? 0;
  const cess = data.totalTax?.cess ?? 0;

  // Calculate total tax if not provided explicitly
  const computedTotalTax =
    data.totalTax?.total !== undefined
      ? data.totalTax.total
      : Number(igst) + Number(cgst) + Number(sgst) + Number(cess);

  const totalTaxFormatted = formatAmount(computedTotalTax);
  const igstFormatted = formatAmount(igst);
  const cgstFormatted = formatAmount(cgst);
  const sgstFormatted = formatAmount(sgst);
  const cessFormatted = formatAmount(cess);

  // Executive KPIs
  const matchedCount = data.matchedCount ?? 0;
  const matchedAmountFormatted = formatAmount(data.matchedAmount);

  const missingInBooksCount = data.missingInBooksCount ?? 0;
  const missingInBooksAmountFormatted = formatAmount(data.missingInBooksAmount ?? 0);

  const missingIn2bCount = data.missingIn2bCount ?? 0;
  const missingIn2bAmountFormatted = formatAmount(data.missingIn2bAmount ?? 0);

  const totalItcAtRiskFormatted = formatAmount(data.totalItcAtRisk ?? 0);

  // Decisions Breakdown
  const decisions = data.decisions || {
    accepted: { count: 0, taxableValue: 0, taxCreditClaimed: 0 },
    pending: { count: 0, taxableValue: 0, taxCreditDeferred: 0 },
    rejected: { count: 0, taxableValue: 0, reasons: [] },
  };

  const acceptedCount = decisions.accepted?.count ?? 0;
  const acceptedTaxable = formatAmount(decisions.accepted?.taxableValue);
  const acceptedTaxCredit = formatAmount(decisions.accepted?.taxCreditClaimed);

  const pendingCount = decisions.pending?.count ?? 0;
  const pendingTaxable = formatAmount(decisions.pending?.taxableValue);
  const pendingTaxCredit = formatAmount(decisions.pending?.taxCreditDeferred);
  const pendingReasons = Array.isArray(decisions.pending?.reasons)
    ? decisions.pending.reasons.map(escapeHtml).join(', ')
    : escapeHtml(decisions.pending?.reasons || '');

  const rejectedCount = decisions.rejected?.count ?? 0;
  const rejectedTaxable = formatAmount(decisions.rejected?.taxableValue);
  const rejectedReasons = Array.isArray(decisions.rejected?.reasons)
    ? decisions.rejected.reasons.map(escapeHtml).join(', ')
    : escapeHtml(decisions.rejected?.reasons || 'Ineligible / Disputed / Duplicate');

  // Sign-off & Audit Details
  const approverName = escapeHtml(
    data.signOff?.approverName || data.approverName || 'Authorized Practitioner'
  );
  const approverId = escapeHtml(data.signOff?.approverId || data.approverId || '');
  const designation = escapeHtml(data.signOff?.designation || 'Chartered Accountant / Tax Practitioner');
  const rawApprovalTimestamp = data.signOff?.approvalTimestamp || data.approvalTimestamp || data.generatedAt;
  const approvalTimestampIso = rawApprovalTimestamp ? new Date(rawApprovalTimestamp).toISOString() : timestamps.iso;
  const clientNotes = escapeHtml(data.signOff?.notes || data.clientNotes || '');

  // Render optional itemized invoice list
  let itemsTableHtml = '';
  if (data.items && data.items.length > 0) {
    const itemRows = data.items
      .map((item) => {
        const invNo = escapeHtml(item.invoiceNo || 'N/A');
        const invDate = escapeHtml(item.invoiceDate || '—');
        const suppGstin = escapeHtml(item.supplierGstin || '—');
        const suppName = escapeHtml(item.supplierName || '—');
        const taxable = formatAmount(item.taxableValue);
        const tax = formatAmount(item.taxAmount);
        const status = escapeHtml(item.status || 'mismatch');
        const imsSuggestion = escapeHtml(item.imsSuggestion || 'none');
        const risk = formatAmount(item.itcAtRisk);
        const notes = escapeHtml(item.notes || '');

        return `<tr>
          <td><code>${invNo}</code></td>
          <td>${invDate}</td>
          <td><code>${suppGstin}</code></td>
          <td>${suppName}</td>
          <td class="text-right">${taxable}</td>
          <td class="text-right">${tax}</td>
          <td><span class="badge badge-neutral">${status}</span></td>
          <td><span class="badge badge-action">${imsSuggestion}</span></td>
          <td class="text-right font-semibold ${item.itcAtRisk ? 'text-risk' : ''}">${risk}</td>
          <td>${notes}</td>
        </tr>`;
      })
      .join('\n');

    itemsTableHtml = `
      <section class="recon-section page-break-avoid">
        <h2 class="section-title">Itemized Inward Invoice Exceptions &amp; Actions</h2>
        <div class="table-responsive">
          <table class="recon-table">
            <thead>
              <tr>
                <th>Invoice No</th>
                <th>Date</th>
                <th>Supplier GSTIN</th>
                <th>Supplier Name</th>
                <th class="text-right">Taxable (₹)</th>
                <th class="text-right">Tax (₹)</th>
                <th>Recon Status</th>
                <th>IMS Action</th>
                <th class="text-right">ITC at Risk (₹)</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${itemRows}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>Reconciliation Summary — ${clientName} (${returnPeriodFormatted})</title>
  <style>
    /* Reset & Clean Typography */
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      color: #0f172a;
      background-color: #ffffff;
      padding: 24px;
      max-width: 1040px;
      margin: 0 auto;
    }

    /* Print Controls */
    .print-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 16px;
      margin-bottom: 24px;
    }

    .print-btn {
      background-color: #2563eb;
      color: #ffffff;
      border: none;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 4px;
      cursor: pointer;
    }

    .print-btn:hover {
      background-color: #1d4ed8;
    }

    /* Header Section */
    .header-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 20px;
      margin-bottom: 24px;
      background-color: #ffffff;
    }

    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }

    .report-title {
      font-size: 20px;
      font-weight: 700;
      color: #0f172a;
      letter-spacing: -0.01em;
    }

    .report-subtitle {
      font-size: 12px;
      color: #475569;
      margin-top: 2px;
    }

    .firm-badge {
      text-align: right;
    }

    .firm-name {
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
    }

    .firm-label {
      font-size: 11px;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .header-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
      font-size: 12px;
    }

    .info-row {
      display: flex;
      margin-bottom: 4px;
    }

    .info-label {
      width: 130px;
      color: #64748b;
      font-weight: 500;
    }

    .info-value {
      flex: 1;
      color: #0f172a;
      font-weight: 600;
    }

    /* Section Styling */
    .recon-section {
      margin-bottom: 24px;
    }

    .section-title {
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6px;
      margin-bottom: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    /* Executive KPI Grid */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-bottom: 16px;
    }

    .kpi-card {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 12px 14px;
      background-color: #f8fafc;
    }

    .kpi-card.highlight-risk {
      border-color: #fca5a5;
      background-color: #fff1f2;
    }

    .kpi-card.highlight-matched {
      border-color: #86efac;
      background-color: #f0fdf4;
    }

    .kpi-title {
      font-size: 11px;
      font-weight: 600;
      color: #475569;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      margin-bottom: 4px;
    }

    .kpi-value {
      font-size: 18px;
      font-weight: 700;
      color: #0f172a;
    }

    .kpi-subtext {
      font-size: 11px;
      color: #64748b;
      margin-top: 4px;
    }

    .text-risk {
      color: #b91c1c !important;
    }

    .text-success {
      color: #15803d !important;
    }

    /* Tax Component Table */
    .tax-summary-box {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 12px;
      background-color: #ffffff;
      margin-bottom: 16px;
    }

    .tax-summary-title {
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 8px;
    }

    .tax-component-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      text-align: center;
    }

    .tax-component-item {
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 8px 6px;
      background-color: #f8fafc;
    }

    .tax-component-label {
      font-size: 10px;
      font-weight: 600;
      color: #64748b;
      text-transform: uppercase;
    }

    .tax-component-value {
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
      margin-top: 2px;
    }

    /* Tables */
    .table-responsive {
      overflow-x: auto;
    }

    .recon-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      text-align: left;
    }

    .recon-table th {
      background-color: #f1f5f9;
      color: #334155;
      font-weight: 600;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      white-space: nowrap;
    }

    .recon-table td {
      padding: 8px 10px;
      border: 1px solid #e2e8f0;
      color: #1e293b;
      vertical-align: top;
    }

    .recon-table tr:nth-child(even) td {
      background-color: #f8fafc;
    }

    .text-right {
      text-align: right;
    }

    .font-semibold {
      font-weight: 600;
    }

    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      background-color: #f1f5f9;
      padding: 2px 4px;
      border-radius: 3px;
      border: 1px solid #e2e8f0;
    }

    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
    }

    .badge-neutral {
      background-color: #e2e8f0;
      color: #334155;
    }

    .badge-action {
      background-color: #dbeafe;
      color: #1e40af;
    }

    /* Statutory Compliance Notes */
    .statutory-box {
      border: 1px solid #cbd5e1;
      border-left: 4px solid #2563eb;
      background-color: #f8fafc;
      border-radius: 4px;
      padding: 14px 18px;
    }

    .statutory-list {
      list-style-type: square;
      padding-left: 20px;
      font-size: 12px;
      color: #334155;
    }

    .statutory-list li {
      margin-bottom: 8px;
      line-height: 1.5;
    }

    .statutory-list li strong {
      color: #0f172a;
    }

    /* Sign-off & Audit Seal Section */
    .signoff-grid {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 16px;
      margin-top: 16px;
    }

    .signoff-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 16px;
      background-color: #ffffff;
    }

    .seal-box {
      border: 2px dashed #0f172a;
      border-radius: 6px;
      padding: 16px;
      background-color: #f8fafc;
      text-align: center;
    }

    .seal-heading {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #0f172a;
      margin-bottom: 8px;
    }

    .seal-hash {
      display: block;
      word-break: break-all;
      font-size: 10px;
      background-color: #ffffff;
      padding: 8px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      color: #0f172a;
      margin-bottom: 8px;
      line-height: 1.4;
    }

    .seal-note {
      font-size: 10px;
      color: #64748b;
    }

    .signature-space {
      margin-top: 36px;
      border-top: 1px solid #0f172a;
      width: 220px;
      padding-top: 4px;
      font-size: 11px;
      color: #475569;
    }

    /* Mandatory Footer */
    .recon-footer {
      text-align: center;
      font-size: 11px;
      color: #64748b;
      border-top: 1px solid #e2e8f0;
      padding-top: 14px;
      margin-top: 24px;
    }

    /* Page Break Helpers */
    .page-break-avoid {
      page-break-inside: avoid;
      break-inside: avoid;
    }

    /* Media Print Overrides */
    @media print {
      @page {
        size: A4 portrait;
        margin: 12mm 15mm 15mm 15mm;
      }

      body {
        padding: 0;
        max-width: 100%;
        color: #000000;
        background-color: #ffffff;
        font-size: 11px;
        line-height: 1.35;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .no-print {
        display: none !important;
      }

      .header-box {
        border-color: #94a3b8;
        padding: 12px;
        margin-bottom: 14px;
      }

      .report-title {
        font-size: 17px;
      }

      .section-title {
        font-size: 13px;
        margin-bottom: 8px;
        padding-bottom: 4px;
      }

      .kpi-grid {
        gap: 8px;
        margin-bottom: 10px;
      }

      .kpi-card {
        padding: 8px 10px;
      }

      .kpi-value {
        font-size: 14px;
      }

      .tax-summary-box {
        padding: 8px;
        margin-bottom: 10px;
      }

      .tax-component-grid {
        gap: 6px;
      }

      .tax-component-item {
        padding: 4px;
      }

      .recon-table th, .recon-table td {
        padding: 5px 6px;
        font-size: 10px;
      }

      .recon-table {
        page-break-inside: auto;
      }

      .recon-table tr {
        page-break-inside: avoid;
        break-inside: avoid;
      }

      thead {
        display: table-header-group;
      }

      tfoot {
        display: table-footer-group;
      }

      .statutory-box {
        padding: 10px 14px;
      }

      .statutory-list {
        font-size: 10.5px;
      }

      .signoff-grid {
        gap: 10px;
        margin-top: 10px;
      }

      .signature-space {
        margin-top: 24px;
      }

      .seal-hash {
        font-size: 9px;
        padding: 4px;
      }

      .recon-footer {
        margin-top: 14px;
        padding-top: 8px;
        font-size: 10px;
      }
    }
  </style>
</head>
<body>

  <!-- Print Toolbar (Screen Only) -->
  <div class="print-bar no-print">
    <div>
      <strong>Reconciliation Print View</strong> &mdash; Generated for ${clientName} (${returnPeriodFormatted})
    </div>
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <!-- Header / Masthead -->
  <header class="header-box page-break-avoid">
    <div class="header-top">
      <div>
        <h1 class="report-title">GST INWARD RECONCILIATION SUMMARY</h1>
        <p class="report-subtitle">Statutory Input Tax Credit Reconciliation &amp; Invoice Management System (IMS) Classification</p>
      </div>
      <div class="firm-badge">
        <div class="firm-label">Practicing Accounting Firm</div>
        <div class="firm-name">${firmName}</div>
      </div>
    </div>

    <div class="header-grid">
      <div>
        <div class="info-row">
          <span class="info-label">Client Name:</span>
          <span class="info-value">${clientName}</span>
        </div>
        <div class="info-row">
          <span class="info-label">Client GSTIN:</span>
          <span class="info-value"><code>${clientGstin}</code></span>
        </div>
        <div class="info-row">
          <span class="info-label">Return Period:</span>
          <span class="info-value">${returnPeriodFormatted} <span style="font-weight: normal; color: #64748b;">(fp: ${returnPeriodFp})</span></span>
        </div>
      </div>

      <div>
        <div class="info-row">
          <span class="info-label">Recon Run ID:</span>
          <span class="info-value"><code>${runId}</code></span>
        </div>
        <div class="info-row">
          <span class="info-label">Generated (UTC):</span>
          <span class="info-value">${timestamps.utc}</span>
        </div>
        <div class="info-row">
          <span class="info-label">Generated (IST):</span>
          <span class="info-value">${timestamps.ist}</span>
        </div>
      </div>
    </div>
  </header>

  <!-- Executive Summary Cards / KPI Table -->
  <section class="recon-section page-break-avoid">
    <h2 class="section-title">Executive Summary &amp; Key Financial Metrics</h2>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-title">Inward Invoices Reconciled</div>
        <div class="kpi-value">${totalInwardInvoices}</div>
        <div class="kpi-subtext">Total Value: ${totalInwardValueFormatted}</div>
      </div>

      <div class="kpi-card highlight-matched">
        <div class="kpi-title">Matched in Books &amp; 2B</div>
        <div class="kpi-value text-success">${matchedCount}</div>
        <div class="kpi-subtext">Matched Amount: ${matchedAmountFormatted}</div>
      </div>

      <div class="kpi-card highlight-risk">
        <div class="kpi-title">Total ITC at Risk</div>
        <div class="kpi-value text-risk">${totalItcAtRiskFormatted}</div>
        <div class="kpi-subtext">Statutory exposure requiring resolution</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-title">Missing in Books (In GSTR-2B)</div>
        <div class="kpi-value">${missingInBooksCount}</div>
        <div class="kpi-subtext">Pending confirmation under Sec 16(2)(b): ${missingInBooksAmountFormatted}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-title">Missing in 2B (Supplier Unfiled)</div>
        <div class="kpi-value">${missingIn2bCount}</div>
        <div class="kpi-subtext">Unreported by supplier under Sec 16(2)(aa): ${missingIn2bAmountFormatted}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-title">Total Tax Reconciled</div>
        <div class="kpi-value">${totalTaxFormatted}</div>
        <div class="kpi-subtext">IGST, CGST, SGST &amp; Cess combined</div>
      </div>
    </div>

    <!-- Component Tax Breakdown -->
    <div class="tax-summary-box">
      <div class="tax-summary-title">Total Tax Reconciled by Statutory Component:</div>
      <div class="tax-component-grid">
        <div class="tax-component-item">
          <div class="tax-component-label">Integrated Tax (IGST)</div>
          <div class="tax-component-value">${igstFormatted}</div>
        </div>
        <div class="tax-component-item">
          <div class="tax-component-label">Central Tax (CGST)</div>
          <div class="tax-component-value">${cgstFormatted}</div>
        </div>
        <div class="tax-component-item">
          <div class="tax-component-label">State/UT Tax (SGST)</div>
          <div class="tax-component-value">${sgstFormatted}</div>
        </div>
        <div class="tax-component-item">
          <div class="tax-component-label">GST Compensation Cess</div>
          <div class="tax-component-value">${cessFormatted}</div>
        </div>
        <div class="tax-component-item" style="background-color: #f1f5f9; border-color: #cbd5e1;">
          <div class="tax-component-label" style="color: #0f172a; font-weight: 700;">Total Tax</div>
          <div class="tax-component-value" style="color: #0f172a;">${totalTaxFormatted}</div>
        </div>
      </div>
    </div>
  </section>

  <!-- Decisions & IMS Breakdown Table -->
  <section class="recon-section page-break-avoid">
    <h2 class="section-title">Invoice Management System (IMS) Actions &amp; Decisions</h2>
    <div class="table-responsive">
      <table class="recon-table">
        <thead>
          <tr>
            <th>IMS Action / Decision</th>
            <th class="text-right">Invoices</th>
            <th class="text-right">Taxable Value (₹)</th>
            <th class="text-right">Tax Credit Impact (₹)</th>
            <th>Statutory Basis &amp; Action Notes</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="font-semibold"><span class="badge badge-action">Accepted</span></td>
            <td class="text-right font-semibold">${acceptedCount}</td>
            <td class="text-right">${acceptedTaxable}</td>
            <td class="text-right font-semibold text-success">${acceptedTaxCredit} (Claimed)</td>
            <td>Inward supplies reconciled with GSTR-2B. Satisfies Section 16(2) statutory conditions; ready for ITC availment in Form GSTR-3B.</td>
          </tr>
          <tr>
            <td class="font-semibold"><span class="badge badge-neutral">Pending</span></td>
            <td class="text-right font-semibold">${pendingCount}</td>
            <td class="text-right">${pendingTaxable}</td>
            <td class="text-right font-semibold text-risk">${pendingTaxCredit} (Deferred)</td>
            <td>Credit deferred pending receipt confirmation under Section 16(2)(b), value mismatch verification, or vendor clarification. ${pendingReasons ? `Reasons: ${pendingReasons}` : ''}</td>
          </tr>
          <tr>
            <td class="font-semibold"><span class="badge badge-neutral" style="background-color: #fee2e2; color: #991b1b;">Rejected</span></td>
            <td class="text-right font-semibold">${rejectedCount}</td>
            <td class="text-right">${rejectedTaxable}</td>
            <td class="text-right font-semibold text-risk">₹0.00 (Ineligible / Reversed)</td>
            <td>Ineligible credit or duplicate record rejected to prevent wrongful claim under Section 16(2) and Interest under Section 50. Reasons: ${rejectedReasons}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <!-- Itemized Exceptions (Rendered only if items array provided) -->
  ${itemsTableHtml}

  <!-- Statutory Compliance Notes -->
  <section class="recon-section page-break-avoid">
    <h2 class="section-title">Statutory Compliance Notes &amp; Regulatory Citations</h2>
    <div class="statutory-box">
      <ul class="statutory-list">
        <li>
          <strong>Invoice Management System (IMS) Cutoff:</strong>
          Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
        </li>
        <li>
          <strong>Section 16(2) CGST Act, 2017 (Conditions for Claiming ITC):</strong>
          No registered person shall be entitled to the credit of any input tax in respect of any supply of goods or services unless:
          (a) they possess a tax invoice or debit note issued by a registered supplier;
          (b) they have received the goods or services or both;
          (c) the tax charged in respect of such supply has been actually paid to the Government; and
          (d) they have furnished the return under Section 39.
        </li>
        <li>
          <strong>Section 16(4) CGST Act, 2017 (Statutory Availment Deadline):</strong>
          A registered person shall not be entitled to take input tax credit in respect of any invoice or debit note for supply of goods or services after the 30th day of November following the end of the financial year to which such invoice pertains, or furnishing of the relevant annual return, whichever is earlier.
        </li>
        <li>
          <strong>Rule 36(4) CGST Rules, 2017 (Restriction of Credit to GSTR-2B):</strong>
          Input tax credit to be availed by a registered person in respect of invoices or debit notes details whereof have not been furnished by suppliers in Form GSTR-1 or using the invoice furnishing facility (IFF) is strictly restricted. Unmatched purchase invoices missing in GSTR-2B cannot be claimed until furnished by the supplier.
        </li>
        <li>
          <strong>Rule 37A CGST Rules, 2017 (Reversal of Unpaid Supplier Credit):</strong>
          Where input tax credit has been availed by a registered person on an invoice but the supplier has not furnished the return in Form GSTR-3B for the tax period by the 30th day of September following the end of financial year, the recipient shall reverse the credit.
        </li>
        <li>
          <strong>Section 50 CGST Act, 2017 (Statutory Interest):</strong>
          Interest under Section 50 is applicable on delayed discharge of tax liabilities or wrongful availment and utilization of Input Tax Credit.
        </li>
      </ul>
    </div>
  </section>

  <!-- Sign-off & Audit Seal -->
  <section class="recon-section page-break-avoid">
    <h2 class="section-title">Verification, Sign-off &amp; Audit Seal</h2>
    <div class="signoff-grid">
      <div class="signoff-box">
        <div class="info-row">
          <span class="info-label">Approver Name:</span>
          <span class="info-value">${approverName}</span>
        </div>
        ${
          approverId
            ? `<div class="info-row">
          <span class="info-label">Approver ID:</span>
          <span class="info-value"><code>${approverId}</code></span>
        </div>`
            : ''
        }
        <div class="info-row">
          <span class="info-label">Designation:</span>
          <span class="info-value">${designation}</span>
        </div>
        <div class="info-row">
          <span class="info-label">Approval Time:</span>
          <span class="info-value"><code>${escapeHtml(approvalTimestampIso)}</code></span>
        </div>
        ${
          clientNotes
            ? `<div class="info-row" style="margin-top: 8px;">
          <span class="info-label">Practitioner Notes:</span>
          <span class="info-value" style="font-weight: normal; color: #334155;">${clientNotes}</span>
        </div>`
            : ''
        }

        <div class="signature-space">
          Authorized Signatory / Seal
        </div>
      </div>

      <div class="seal-box">
        <div class="seal-heading">Cryptographic Verification Seal</div>
        <span class="seal-note" style="display: block; margin-bottom: 4px;">SHA-256 Payload Hash:</span>
        <code class="seal-hash">${payloadHash}</code>
        <p class="seal-note">
          Computed over canonical input payload using SHA-256. Guarantees deterministic mathematical reconciliation and tamper-evident audit records.
        </p>
      </div>
    </div>
  </section>

  <!-- Mandatory Statutory Footer -->
  <footer class="recon-footer">Prepared by software. Verified and filed by a person.</footer>

</body>
</html>`;

  return {
    html,
    payloadHash,
  };
}
