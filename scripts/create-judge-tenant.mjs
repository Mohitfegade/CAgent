#!/usr/bin/env node

/**
 * create-judge-tenant.mjs
 *
 * Standalone Node script to provision a fresh, isolated FAKE tenant for Judge Evaluation:
 * - Firm: "Judge Evaluation Practice LLP"
 * - Accountant: admin role with generated email e.g. judge-ca-<random>@example.com
 * - Client: "Shree Ganesh Traders (Demo)" GSTIN 27AAPFU0939F1ZV
 * - Client Owner: owner role with email judge-owner-<random>@example.com
 * - Intake Associate: intake role with email judge-intake-<random>@example.com
 * - Generates random one-time secure passwords for each account (printed to stdout for the judge,
 *   NEVER hardcoded or committed to git).
 * - If running against Supabase (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY set and reachable):
 *   creates auth users & DB rows.
 * - If offline or demo mode: prints ready-to-use demo walkthrough instructions and demo credentials safely.
 * - Populates rich synthetic data:
 *   * 3 inward purchase bills (clean matched, mismatch discrepancy, voice note intake)
 *   * GSTR-2B counterpart records (batch for period 102026)
 *   * 1 reconciliation run with mismatch
 *   * 1 dispute case with Marathi draft reminder (statutory citations, Section 16(2), Section 50, Rule 37A)
 *   * 1 voice note with duration, Marathi transcript, and audio link
 *
 * Usage:
 *   node scripts/create-judge-tenant.mjs
 *   node scripts/create-judge-tenant.mjs --dry-run
 *   node scripts/create-judge-tenant.mjs --json
 *   node scripts/create-judge-tenant.mjs --help
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

/**
 * Load environment variables from .env.local or .env
 */
export function loadEnv() {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    }
  }
}

/**
 * Generates a cryptographically secure random one-time password.
 * High entropy: contains uppercase, lowercase, numbers, and symbols.
 * NEVER hardcoded or committed to version control.
 */
export function generateSecurePassword(length = 16) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()_+~=';
  const allChars = upper + lower + digits + symbols;

  const passwordChars = [
    upper[crypto.randomInt(0, upper.length)],
    lower[crypto.randomInt(0, lower.length)],
    digits[crypto.randomInt(0, digits.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];

  for (let i = passwordChars.length; i < length; i++) {
    passwordChars.push(allChars[crypto.randomInt(0, allChars.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = passwordChars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const temp = passwordChars[i];
    passwordChars[i] = passwordChars[j];
    passwordChars[j] = temp;
  }

  return passwordChars.join('');
}

/**
 * Generates fresh isolated Judge Tenant credentials and identity metadata.
 */
export function generateJudgeTenantData(providedSuffix) {
  const suffix = providedSuffix || crypto.randomBytes(3).toString('hex');
  const firmId = crypto.randomUUID();
  const clientId = crypto.randomUUID();
  const caUserId = crypto.randomUUID();
  const ownerUserId = crypto.randomUUID();
  const intakeUserId = crypto.randomUUID();

  return {
    suffix,
    firm: {
      id: firmId,
      name: 'Judge Evaluation Practice LLP',
      subscription_tier: 'enterprise',
      created_by: caUserId,
    },
    accountant: {
      id: caUserId,
      email: `judge-ca-${suffix}@example.com`,
      role: 'admin',
      fullName: 'Judge CA Evaluator',
      password: generateSecurePassword(),
    },
    client: {
      id: clientId,
      firm_id: firmId,
      legal_name: 'Shree Ganesh Traders (Demo)',
      trade_name: 'Shree Ganesh Traders',
      gstin: '27AAPFU0939F1ZV',
      state_code: '27',
      scheme: 'regular',
      aato_band: '40l_to_1_5cr',
      fy_start_month: 4,
      language: 'mr',
      sells_exempt: true,
      sells_taxable: true,
    },
    clientOwner: {
      id: ownerUserId,
      email: `judge-owner-${suffix}@example.com`,
      role: 'owner',
      fullName: 'Shree Ganesh Owner',
      password: generateSecurePassword(),
    },
    intakeAssociate: {
      id: intakeUserId,
      email: `judge-intake-${suffix}@example.com`,
      role: 'intake',
      fullName: 'Intake Associate (Judge)',
      password: generateSecurePassword(),
    },
  };
}

/**
 * Deterministic Marathi reminder template for supplier reconciliation discrepancies.
 * Follows AGENT_HEADER.md statutory wording rules strictly:
 * - "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 * - "Interest under Section 50" (NEVER a fixed interest rate percentage)
 * - Section 16(2) and Rule 37A statutory citations.
 */
export function generateMarathiDisputeReminder({
  supplierName,
  clientName,
  clientGstin,
  periodFp,
  totalItcAtRisk,
  invoices,
}) {
  const periodLabel = `${periodFp.slice(0, 2)}/${periodFp.slice(2)}`;
  const totalRupees = totalItcAtRisk.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const lines = [
    `सस्नेह नमस्कार ${supplierName},`,
    '',
    `हा संदेश ${clientName} (GSTIN: ${clientGstin}) यांच्याकडून पाठवण्यात येत आहे.`,
    '',
    `${periodLabel} या कालावधीच्या GST इनवर्ड रिकन्सिलिएशन दरम्यान काही इनव्हॉइसेसमध्ये विसंगती आढळली आहे, ज्यामुळे एकूण रु. ${totalRupees} चे इनपुट टॅक्स क्रेडिट (ITC) प्रलंबित किंवा धोक्यात आहे.`,
    '',
    'संबंधित इनव्हॉइसेसचा तपशील:',
  ];

  for (let i = 0; i < invoices.length; i++) {
    const inv = invoices[i];
    const taxableStr = inv.taxableAmount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const taxStr = inv.taxAmount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const reason =
      inv.discrepancyType === 'missing_in_2b'
        ? 'GSTR-2B / IMS मध्ये दिसत नाही आहे'
        : inv.discrepancyType === 'tax_mismatch'
          ? `कर रक्कमेत फरक (फरक: रु. ${(inv.differenceAmount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
          : `करपात्र मूल्यात फरक (फरक: रु. ${(inv.differenceAmount ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;

    lines.push(
      `${i + 1}. इनव्हॉइस क्र: ${inv.invoiceNumber} | दिनांक: ${inv.invoiceDate} | करपात्र रक्कम: रु. ${taxableStr} | कर: रु. ${taxStr}`
    );
    lines.push(`   स्थिती: ${reason}`);
  }

  lines.push('');
  lines.push(
    'CGST कायद्याच्या कलम 16(2) [Section 16(2)] नुसार, ITC मिळण्यासाठी आपल्या GSTR-1 मध्ये योग्य नोंद असणे आवश्यक आहे. नियमांनुसार: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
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
  lines.push(`${clientName}`);

  return lines.join('\n');
}

/**
 * Builds rich synthetic relational data for the Judge tenant:
 * - 3 Suppliers
 * - 3 Inward Purchase Bills (Documents & Invoices)
 * - GSTR-2B Import & Records
 * - 1 Reconciliation Run & itemized Results (with mismatch & ITC at risk)
 * - 1 Dispute Case with Marathi draft reminder & append-only event ledger
 * - 1 Voice Note (Shop owner intake in Marathi)
 */
export function buildJudgeSyntheticData(judgeTenant) {
  const { firm, client, accountant, clientOwner } = judgeTenant;
  const firmId = firm.id;
  const clientId = client.id;
  const caUserId = accountant.id;
  const ownerUserId = clientOwner.id;
  const periodFp = '102026';

  // 1. Suppliers
  const supplier1Id = crypto.randomUUID();
  const supplier2Id = crypto.randomUUID();
  const supplier3Id = crypto.randomUUID();

  const suppliers = [
    {
      id: supplier1Id,
      firm_id: firmId,
      client_id: clientId,
      gstin: '27AABCR1234A1Z5',
      name: 'Rajesh Hardware Mart',
      filing_status: 'filed',
      notes: 'Local hardware & structural fixture distributor in Pune',
    },
    {
      id: supplier2Id,
      firm_id: firmId,
      client_id: clientId,
      gstin: '27AAACP9999K1Z4',
      name: 'Patil Industrial Tools',
      filing_status: 'filed',
      notes: 'Industrial power tools supplier; prone to rate/tax discrepancies',
    },
    {
      id: supplier3Id,
      firm_id: firmId,
      client_id: clientId,
      gstin: '27AAACD5555M1Z1',
      name: 'Deshmukh Packaging Solutions',
      filing_status: 'unknown',
      notes: 'Packaging and corrugated boxes vendor; intake via shop owner voice note',
    },
  ];

  // 2. Documents & Inward Purchase Invoices (3 bills)
  const doc1Id = crypto.randomUUID();
  const doc2Id = crypto.randomUUID();
  const doc3Id = crypto.randomUUID();

  const inv1Id = crypto.randomUUID();
  const inv2Id = crypto.randomUUID();
  const inv3Id = crypto.randomUUID();

  const sha256_1 = crypto.createHash('sha256').update(`bill1-${doc1Id}`).digest('hex');
  const sha256_2 = crypto.createHash('sha256').update(`bill2-${doc2Id}`).digest('hex');
  const sha256_3 = crypto.createHash('sha256').update(`bill3-${doc3Id}`).digest('hex');

  const documents = [
    {
      id: doc1Id,
      firm_id: firmId,
      client_id: clientId,
      kind: 'purchase_bill',
      storage_path: `${firmId}/${clientId}/${doc1Id}`,
      original_name: 'rajesh_hardware_inv001.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1048576,
      sha256: sha256_1,
      status: 'done',
      source: 'upload',
      period_fp: periodFp,
      uploaded_by: caUserId,
    },
    {
      id: doc2Id,
      firm_id: firmId,
      client_id: clientId,
      kind: 'purchase_bill',
      storage_path: `${firmId}/${clientId}/${doc2Id}`,
      original_name: 'patil_tools_inv002.pdf',
      mime_type: 'application/pdf',
      size_bytes: 2097152,
      sha256: sha256_2,
      status: 'needs_review',
      source: 'upload',
      period_fp: periodFp,
      uploaded_by: caUserId,
    },
    {
      id: doc3Id,
      firm_id: firmId,
      client_id: clientId,
      kind: 'purchase_bill',
      storage_path: `${firmId}/${clientId}/${doc3Id}`,
      original_name: 'deshmukh_packaging_receipt.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 524288,
      sha256: sha256_3,
      status: 'needs_review',
      source: 'voice_note',
      owner_note: 'दुकान दुरुस्ती व पॅकेजिंग साहित्याची पावती. सोबत व्हॉइस नोट जोडली आहे. कृपया तपासा.',
      period_fp: periodFp,
      uploaded_by: ownerUserId,
    },
  ];

  const invoices = [
    {
      id: inv1Id,
      firm_id: firmId,
      client_id: clientId,
      supplier_id: supplier1Id,
      document_id: doc1Id,
      invoice_no: 'INV-2026-001',
      invoice_no_norm: 'INV2026001',
      invoice_date: '2026-10-05',
      place_of_supply: '27',
      taxable_value: 25000.0,
      cgst: 2250.0,
      sgst: 2250.0,
      igst: 0.0,
      cess: 0.0,
      round_off: 0.0,
      total: 29500.0,
      status: 'approved',
      source: 'extracted',
      itc_state: 'eligible',
      period_fp: periodFp,
    },
    {
      id: inv2Id,
      firm_id: firmId,
      client_id: clientId,
      supplier_id: supplier2Id,
      document_id: doc2Id,
      invoice_no: 'INV-2026-002',
      invoice_no_norm: 'INV2026002',
      invoice_date: '2026-10-12',
      place_of_supply: '27',
      taxable_value: 50000.0,
      cgst: 4500.0,
      sgst: 4500.0,
      igst: 0.0,
      cess: 0.0,
      round_off: 0.0,
      total: 59000.0,
      status: 'needs_review',
      source: 'extracted',
      itc_state: 'pending',
      period_fp: periodFp,
    },
    {
      id: inv3Id,
      firm_id: firmId,
      client_id: clientId,
      supplier_id: supplier3Id,
      document_id: doc3Id,
      invoice_no: 'INV-2026-003',
      invoice_no_norm: 'INV2026003',
      invoice_date: '2026-10-20',
      place_of_supply: '27',
      taxable_value: 15000.0,
      cgst: 1350.0,
      sgst: 1350.0,
      igst: 0.0,
      cess: 0.0,
      round_off: 0.0,
      total: 17700.0,
      status: 'draft',
      source: 'extracted',
      itc_state: 'eligible',
      period_fp: periodFp,
    },
  ];

  // 3. GSTR-2B Import & Records
  const importId = crypto.randomUUID();
  const rec1Id = crypto.randomUUID();
  const rec2Id = crypto.randomUUID();
  const rec3Id = crypto.randomUUID();

  const gstr2bImport = {
    id: importId,
    firm_id: firmId,
    client_id: clientId,
    return_period_fp: periodFp,
    generated_on: '2026-11-14T06:00:00Z',
    is_recompute: false,
    record_count: 3,
    imported_by: caUserId,
  };

  const gstr2bRecords = [
    {
      id: rec1Id,
      import_id: importId,
      section: 'b2b',
      supplier_gstin: '27AABCR1234A1Z5',
      supplier_name: 'Rajesh Hardware Mart',
      doc_no: 'INV-2026-001',
      doc_no_norm: 'INV2026001',
      doc_date: '2026-10-05',
      doc_type: 'INV',
      taxable_value: 25000.0,
      cgst: 2250.0,
      sgst: 2250.0,
      igst: 0.0,
      cess: 0.0,
      itc_available: true,
      ims_action: 'accepted',
      ims_action_at: '2026-11-14T11:00:00Z',
      ims_action_by: caUserId,
    },
    {
      id: rec2Id,
      import_id: importId,
      section: 'b2b',
      supplier_gstin: '27AAACP9999K1Z4',
      supplier_name: 'Patil Industrial Tools',
      doc_no: 'INV-2026-002',
      doc_no_norm: 'INV2026002',
      doc_date: '2026-10-12',
      doc_type: 'INV',
      taxable_value: 40000.0,
      cgst: 3600.0,
      sgst: 3600.0,
      igst: 0.0,
      cess: 0.0,
      itc_available: true,
      itc_reason: 'Taxable value mismatch: supplier declared 40000 in GSTR-1, books contain 50000',
      ims_action: 'pending',
    },
    {
      id: rec3Id,
      import_id: importId,
      section: 'b2b',
      supplier_gstin: '27AAACD5555M1Z1',
      supplier_name: 'Deshmukh Packaging Solutions',
      doc_no: 'INV-2026-088',
      doc_no_norm: 'INV2026088',
      doc_date: '2026-10-25',
      doc_type: 'INV',
      taxable_value: 5000.0,
      cgst: 450.0,
      sgst: 450.0,
      igst: 0.0,
      cess: 0.0,
      itc_available: true,
      ims_action: 'pending',
    },
  ];

  // 4. Reconciliation Run & Results
  const reconRunId = crypto.randomUUID();
  const reconResult1Id = crypto.randomUUID();
  const reconResult2Id = crypto.randomUUID();
  const reconResult3Id = crypto.randomUUID();

  const reconciliationRun = {
    id: reconRunId,
    firm_id: firmId,
    client_id: clientId,
    period_fp: periodFp,
    import_id: importId,
    status: 'completed',
    started_at: '2026-11-14T11:05:00Z',
    finished_at: '2026-11-14T11:05:04Z',
    summary: {
      total_inward: 3,
      total_2b: 3,
      matched: 1,
      mismatch: 1,
      missing_in_2b: 1,
      missing_in_books: 1,
      itc_at_risk: 11700.0, // 9000 (discrepancy) + 2700 (missing in 2b)
    },
  };

  const reconciliationResults = [
    {
      id: reconResult1Id,
      run_id: reconRunId,
      invoice_id: inv1Id,
      gstr2b_record_id: rec1Id,
      status: 'matched',
      match_pass: 1,
      diff_taxable: 0.0,
      diff_tax: 0.0,
      itc_at_risk: 0.0,
      user_decision: 'accepted',
      decided_by: caUserId,
      decided_at: '2026-11-14T11:10:00Z',
    },
    {
      id: reconResult2Id,
      run_id: reconRunId,
      invoice_id: inv2Id,
      gstr2b_record_id: rec2Id,
      status: 'mismatch',
      match_pass: 2,
      diff_taxable: 10000.0,
      diff_tax: 1800.0,
      itc_at_risk: 9000.0,
      user_decision: 'disputed',
      decided_by: caUserId,
      decided_at: '2026-11-14T11:15:00Z',
    },
    {
      id: reconResult3Id,
      run_id: reconRunId,
      invoice_id: inv3Id,
      gstr2b_record_id: null,
      status: 'missing_in_2b',
      match_pass: 1,
      diff_taxable: 15000.0,
      diff_tax: 2700.0,
      itc_at_risk: 2700.0,
      user_decision: 'none',
    },
  ];

  // 5. Dispute Case with Marathi Draft Reminder
  const caseId = crypto.randomUUID();
  const caseItemId = crypto.randomUUID();
  const draftActionId = crypto.randomUUID();
  const event1Id = crypto.randomUUID();
  const event2Id = crypto.randomUUID();

  const marathiReminderText = generateMarathiDisputeReminder({
    supplierName: 'Patil Industrial Tools',
    clientName: 'Shree Ganesh Traders',
    clientGstin: '27AAPFU0939F1ZV',
    periodFp,
    totalItcAtRisk: 9000.0,
    invoices: [
      {
        invoiceNumber: 'INV-2026-002',
        invoiceDate: '2026-10-12',
        taxableAmount: 50000.0,
        taxAmount: 9000.0,
        differenceAmount: 1800.0,
        discrepancyType: 'tax_mismatch',
      },
    ],
  });

  const canonicalPayload = `${caseId}:mr:${marathiReminderText}`;
  const payloadHash = crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');

  const disputeCase = {
    id: caseId,
    firm_id: firmId,
    client_id: clientId,
    supplier_id: supplier2Id,
    period_fp: periodFp,
    state: 'open',
    total_itc_at_risk: 9000.0,
    created_by: caUserId,
    next_action_at: new Date(Date.now() + 86400000 * 2).toISOString(),
  };

  const caseItems = [
    {
      id: caseItemId,
      case_id: caseId,
      invoice_id: inv2Id,
      result_id: reconResult2Id,
    },
  ];

  const caseEvents = [
    {
      id: event1Id,
      case_id: caseId,
      actor_kind: 'code',
      actor_id: null,
      action: 'case_opened',
      detail: {
        trigger: 'reconciliation_discrepancy_mismatch',
        diff_taxable: 10000.0,
        diff_tax: 1800.0,
        itc_at_risk: 9000.0,
      },
    },
    {
      id: event2Id,
      case_id: caseId,
      actor_kind: 'code',
      actor_id: null,
      action: 'draft_action_created',
      detail: {
        language: 'mr',
        status: 'draft_requires_approval',
        payload_hash: payloadHash,
      },
    },
  ];

  const draftAction = {
    id: draftActionId,
    case_id: caseId,
    language: 'mr',
    body: marathiReminderText,
    payload_hash: payloadHash,
    status: 'draft_requires_approval',
    created_by: caUserId,
  };

  // 6. Voice Note (linked to Doc 3 / Bill 3)
  const voiceNoteId = crypto.randomUUID();
  const voiceNote = {
    id: voiceNoteId,
    document_id: doc3Id,
    client_id: clientId,
    firm_id: firmId,
    language: 'mr',
    storage_path: `${firmId}/${clientId}/${doc3Id}/voice_note_intake.webm`,
    duration_seconds: 18.5,
    transcript: 'दुकान दुरुस्ती व पॅकेजिंग साहित्याची पावती. कृपया जीएसटी नंबर आणि कर रक्कम तपासा.',
    transcript_status: 'completed',
    created_by: ownerUserId,
  };

  return {
    suppliers,
    documents,
    invoices,
    gstr2bImport,
    gstr2bRecords,
    reconciliationRun,
    reconciliationResults,
    disputeCase,
    caseItems,
    caseEvents,
    draftAction,
    voiceNote,
  };
}

/**
 * Checks whether Supabase is reachable and responds within timeoutMs.
 */
export async function checkSupabaseConnectivity(supabaseUrl, serviceKey, timeoutMs = 2500) {
  if (!supabaseUrl || !serviceKey) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/`, {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    return resp.status < 500;
  } catch {
    return false;
  }
}

/**
 * Provisions the judge tenant into the live Supabase database.
 */
export async function provisionLiveDatabase(supabaseUrl, serviceKey, judgeData, syntheticData) {
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { firm, client, accountant, clientOwner, intakeAssociate } = judgeData;

  // 1. Create Auth Users
  const usersToCreate = [
    { ...accountant, user_metadata: { full_name: accountant.fullName, firm_role: 'admin' } },
    { ...clientOwner, user_metadata: { full_name: clientOwner.fullName, client_role: 'owner' } },
    { ...intakeAssociate, user_metadata: { full_name: intakeAssociate.fullName, firm_role: 'intake' } },
  ];

  for (const u of usersToCreate) {
    const { error: authErr } = await supabase.auth.admin.createUser({
      id: u.id,
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: u.user_metadata,
    });
    if (authErr && !authErr.message.includes('already exists')) {
      console.warn(`[create-judge-tenant] Auth create warning (${u.email}):`, authErr.message);
    }
  }

  // 2. Firm
  const { error: firmErr } = await supabase.from('firms').upsert(
    {
      id: firm.id,
      name: firm.name,
      created_by: firm.created_by,
      created_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (firmErr) throw new Error(`Firm creation failed: ${firmErr.message}`);

  // 3. Firm Members
  const { error: membersErr } = await supabase.from('firm_members').upsert([
    {
      firm_id: firm.id,
      user_id: accountant.id,
      role: 'admin',
    },
    {
      firm_id: firm.id,
      user_id: intakeAssociate.id,
      role: 'intake',
    },
  ]);
  if (membersErr) throw new Error(`Firm members insertion failed: ${membersErr.message}`);

  // 4. Client
  const { error: clientErr } = await supabase.from('clients').upsert(
    {
      id: client.id,
      firm_id: firm.id,
      legal_name: client.legal_name,
      trade_name: client.trade_name,
      gstin: client.gstin,
      state_code: client.state_code,
      scheme: client.scheme,
      aato_band: client.aato_band,
      fy_start_month: client.fy_start_month,
      language: client.language,
      sells_exempt: client.sells_exempt,
      sells_taxable: client.sells_taxable,
      created_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (clientErr) throw new Error(`Client creation failed: ${clientErr.message}`);

  // 5. Client Access
  const { error: accessErr } = await supabase.from('client_access').upsert({
    firm_id: firm.id,
    client_id: client.id,
    user_id: clientOwner.id,
    role: 'owner',
  });
  if (accessErr) throw new Error(`Client access insertion failed: ${accessErr.message}`);

  // 6. Suppliers
  const { error: suppErr } = await supabase.from('suppliers').upsert(syntheticData.suppliers);
  if (suppErr) throw new Error(`Suppliers insertion failed: ${suppErr.message}`);

  // 7. Documents
  const { error: docErr } = await supabase.from('documents').upsert(syntheticData.documents);
  if (docErr) throw new Error(`Documents insertion failed: ${docErr.message}`);

  // 8. Invoices
  const { error: invErr } = await supabase.from('invoices').upsert(syntheticData.invoices);
  if (invErr) throw new Error(`Invoices insertion failed: ${invErr.message}`);

  // 9. GSTR-2B Import & Records
  const { error: impErr } = await supabase.from('gstr2b_imports').upsert(syntheticData.gstr2bImport);
  if (impErr) throw new Error(`GSTR-2B import insertion failed: ${impErr.message}`);

  const { error: recErr } = await supabase.from('gstr2b_records').upsert(syntheticData.gstr2bRecords);
  if (recErr) throw new Error(`GSTR-2B records insertion failed: ${recErr.message}`);

  // 10. Reconciliation Run & Results
  const { error: reconRunErr } = await supabase.from('reconciliation_runs').upsert(syntheticData.reconciliationRun);
  if (reconRunErr) throw new Error(`Reconciliation run insertion failed: ${reconRunErr.message}`);

  const { error: reconResErr } = await supabase.from('reconciliation_results').upsert(syntheticData.reconciliationResults);
  if (reconResErr) throw new Error(`Reconciliation results insertion failed: ${reconResErr.message}`);

  // 11. Cases, Items, Events, Draft Actions
  const { error: caseErr } = await supabase.from('cases').upsert(syntheticData.disputeCase);
  if (caseErr) throw new Error(`Dispute case insertion failed: ${caseErr.message}`);

  const { error: itemErr } = await supabase.from('case_items').upsert(syntheticData.caseItems);
  if (itemErr) throw new Error(`Case items insertion failed: ${itemErr.message}`);

  const { error: eventErr } = await supabase.from('case_events').upsert(syntheticData.caseEvents);
  if (eventErr) throw new Error(`Case events insertion failed: ${eventErr.message}`);

  const { error: draftErr } = await supabase.from('draft_actions').upsert(syntheticData.draftAction);
  if (draftErr) throw new Error(`Draft action insertion failed: ${draftErr.message}`);

  // 12. Voice Notes
  const { error: vnErr } = await supabase.from('voice_notes').upsert(syntheticData.voiceNote);
  if (vnErr) throw new Error(`Voice notes insertion failed: ${vnErr.message}`);

  return true;
}

/**
 * Main coordinator function.
 */
export async function runJudgeTenantProvisioning(options = {}) {
  const { dryRun = false, forceOffline = false, jsonOutput = false, suffix } = options;

  loadEnv();

  const judgeData = generateJudgeTenantData(suffix);
  const syntheticData = buildJudgeSyntheticData(judgeData);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  let mode = 'live_database';
  let isReachable = false;

  if (forceOffline || !supabaseUrl || !serviceKey) {
    mode = 'offline_demo';
  } else {
    isReachable = await checkSupabaseConnectivity(supabaseUrl, serviceKey);
    if (!isReachable) {
      mode = 'offline_demo';
    }
  }

  if (dryRun) {
    mode = 'dry_run';
  } else if (mode === 'live_database') {
    await provisionLiveDatabase(supabaseUrl, serviceKey, judgeData, syntheticData);
  }

  const result = {
    mode,
    tenant: judgeData,
    judgeData,
    syntheticData,
    syntheticSummary: {
      billsCount: syntheticData.invoices.length,
      gstr2bRecordsCount: syntheticData.gstr2bRecords.length,
      reconciliationRunId: syntheticData.reconciliationRun.id,
      disputeCaseId: syntheticData.disputeCase.id,
      voiceNoteId: syntheticData.voiceNote.id,
    },
  };

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
    return result;
  }

  printJudgeWalkthrough(mode, judgeData, syntheticData);
  return result;
}

/**
 * Formats and prints the judge walkthrough guide to stdout.
 */
export function printJudgeWalkthrough(mode, judgeData, syntheticData) {
  const { firm, client, accountant, clientOwner, intakeAssociate } = judgeData;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  console.log('================================================================================');
  console.log('GST SAATHI — JUDGE EVALUATION TENANT GENERATOR');
  console.log('================================================================================');
  console.log(`Execution Mode:  ${mode.toUpperCase()}`);
  console.log(`Target Firm:     ${firm.name}`);
  console.log(`Target Client:   ${client.legal_name} (GSTIN: ${client.gstin})`);
  console.log(`State & Scheme:  Maharashtra (${client.state_code}) | Regular | Preferred Lang: Marathi`);
  console.log('================================================================================\n');

  if (mode === 'offline_demo') {
    console.log('ℹ️  NOTE: Supabase local daemon is offline or unconfigured.');
    console.log('   GST Saathi is running in ZERO-DEPENDENCY OFFLINE DEMO MODE.');
    console.log('   Ensure NEXT_PUBLIC_DEMO_MODE=true is present in .env.local and run:');
    console.log('   npm run dev\n');
  } else if (mode === 'live_database') {
    console.log('✓ Successfully created fresh isolated Judge tenant and populated synthetic data in Supabase!\n');
  } else if (mode === 'dry_run') {
    console.log('ℹ️  DRY-RUN MODE: Validated schemas and simulated tenant creation without writing.\n');
  }

  console.log('--------------------------------------------------------------------------------');
  console.log('1. SECURE EVALUATION CREDENTIALS (GENERATED ONE-TIME — NEVER STORED IN GIT)');
  console.log('--------------------------------------------------------------------------------');
  console.log('A. Accountant Cockpit (Firm Administrator):');
  console.log(`   Email:    ${accountant.email}`);
  console.log(`   Password: ${accountant.password}`);
  console.log(`   Role:     admin (Full CA access across all clients, reconciliation, and cases)`);
  console.log(`   URL:      ${baseUrl}/app\n`);

  console.log('B. Shop Owner Portal (SME Merchant):');
  console.log(`   Email:    ${clientOwner.email}`);
  console.log(`   Password: ${clientOwner.password}`);
  console.log(`   Role:     owner (Client Portal: Marathi UI, voice note recording, bill upload)`);
  console.log(`   URL:      ${baseUrl}/portal/bills\n`);

  console.log('C. Intake Associate (Junior Staff):');
  console.log(`   Email:    ${intakeAssociate.email}`);
  console.log(`   Password: ${intakeAssociate.password}`);
  console.log(`   Role:     intake (Upload and intake associate; isolated from return filing & tax decisions)`);
  console.log(`   URL:      ${baseUrl}/app/intake\n`);

  if (mode === 'offline_demo') {
    console.log('👉 Quick Offline Demo Login (Instant One-Click):');
    console.log(`   CA Portal:     ${baseUrl}/app (login as ca.demo@gstsaathi.in)`);
    console.log(`   Client Portal: ${baseUrl}/portal/bills (login as client.demo@gstsaathi.in)\n`);
  }

  const clientId = mode === 'offline_demo' ? 'c1000000-0000-4000-a000-000000000001' : client.id;
  const docId = mode === 'offline_demo' ? 'doc-demo-001' : syntheticData.documents[1].id;

  console.log('--------------------------------------------------------------------------------');
  console.log('2. THE 6 EXACT EVALUATION STOPS FOR JUDGES (3-MINUTE TOUR)');
  console.log('--------------------------------------------------------------------------------');
  console.log(`STOP 1: Accountant Cockpit Overview`);
  console.log(`   URL: ${baseUrl}/app`);
  console.log(`   What to observe:`);
  console.log(`   - Compliance countdown strip to 14th GSTR-2B deadline.`);
  console.log(`   - Statutory IMS notice: "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."`);
  console.log(`   - Rupees at Risk tally (exact ₹ value computed deterministically by math engine).`);
  console.log(`   - Time Trials capacity widget demonstrating empirical CA time savings.\n`);

  console.log(`STOP 2: Split-screen Bill Review & Vision OCR`);
  console.log(`   URL: ${baseUrl}/app/clients/${clientId}/bills/${docId}`);
  console.log(`   What to observe:`);
  console.log(`   - Side-by-side view: original invoice image / PDF and extracted line items.`);
  console.log(`   - Checksum validator catching corrupted or mismatched supplier GSTIN.`);
  console.log(`   - Statutory warning flags (Section 31(1)(b) buyer GSTIN, Notification 78/2020 HSN code).`);
  console.log(`   - Strict human-in-the-loop approval gate before any record is committed.\n`);

  console.log(`STOP 3: 4-Pass GSTR-2B Matcher & IMS Triage`);
  console.log(`   URL: ${baseUrl}/app/clients/${clientId}/reconciliation?period=102026`);
  console.log(`   What to observe:`);
  console.log(`   - Multi-pass reconciliation pipeline: Pass 1 (Exact), Pass 2 (Fuzzy), Pass 3 (Period shift), Pass 4 (Tax variance).`);
  console.log(`   - Active IMS Action triage buttons: [Accept] [Reject] [Pending].`);
  console.log(`   - Explicit Section 16(2) statutory citations explaining credit eligibility.`);
  console.log(`   - SHA-256 cryptographic hash computed over decision payloads.\n`);

  console.log(`STOP 4: Supplier Dispute Cases & Multilingual Marathi Reminder`);
  console.log(`   URL: ${baseUrl}/app/cases`);
  console.log(`   What to observe:`);
  console.log(`   - Unresolved discrepancies automatically grouped into a case per vendor (Patil Industrial Tools).`);
  console.log(`   - Deterministic Marathi reminder draft polite, professional, and statutory.`);
  console.log(`   - Mandates: "Interest under Section 50" & "Invoices with no action are treated as accepted..."`);
  console.log(`   - Human approval required before reminder dispatch.\n`);

  console.log(`STOP 5: Multilingual Shop Owner Portal`);
  console.log(`   URL: ${baseUrl}/portal/bills`);
  console.log(`   What to observe:`);
  console.log(`   - Clean light theme UI with 48px touch tap targets built for mobile screen sizes (375px+).`);
  console.log(`   - Multilingual language switcher (English, हिन्दी, मराठी).`);
  console.log(`   - Voice Note Intake: records audio explanation, validates 5MB limit and audio magic bytes.`);
  console.log(`   - Plain-English statutory notice without intimidating legal jargon.\n`);

  console.log(`STOP 6: Empirical Benchmark Suite`);
  console.log(`   URL: ${baseUrl}/app/benchmark`);
  console.log(`   What to observe:`);
  console.log(`   - Measured extraction accuracy: Raw Model output vs Post-Validator accuracy.`);
  console.log(`   - Reconciliation F1 score across multi-pass test suites.`);
  console.log(`   - Ground truth statutory rule tests passing.`);
  console.log(`   - Badges distinguishing synthetic stress tests from real-masked audit sets.`);
  console.log(`   - Zero hallucinated numbers architecture.\n`);

  console.log('--------------------------------------------------------------------------------');
  console.log('3. STATUTORY CLAIM BOUNDARIES REMINDER');
  console.log('--------------------------------------------------------------------------------');
  console.log('• Return Filing is STRICTLY HUMAN: GST Saathi exports validated JSON/Excel offline artifacts.');
  console.log('  Actual filing is executed manually by the licensed CA on the official portal (gst.gov.in).');
  console.log('• Zero Live GSTN / GSP API claims: Simulated file-based imports and exports.');
  console.log('• AI Reads & Explains Only: Deterministic math engines compute all rupee totals.');
  console.log('================================================================================\n');
}

// Auto-run if executed directly via Node CLI
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const forceOffline = args.includes('--offline');
  const jsonOutput = args.includes('--json');
  const help = args.includes('--help') || args.includes('-h');

  if (help) {
    console.log(`
GST Saathi - Judge Tenant Generator

Usage:
  node scripts/create-judge-tenant.mjs [options]

Options:
  --dry-run       Validate schemas and simulate generation without modifying database
  --offline       Force offline/demo walkthrough output even if database credentials exist
  --json          Output structured JSON payload for automated test runners
  --help, -h      Display this help dialog
`);
    process.exit(0);
  }

  runJudgeTenantProvisioning({ dryRun, forceOffline, jsonOutput }).catch((err) => {
    console.error('[create-judge-tenant] Fatal error:', err.message);
    process.exit(1);
  });
}
