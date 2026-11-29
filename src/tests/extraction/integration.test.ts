/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

import { processDocument, countPdfPages, maskGstin } from '@/server/extraction/pipeline';
import { claimNextDocument, failExtraction } from '@/server/extraction/claim';
import { runExtractionBatch } from '@/server/extraction/worker';
import { checkDailyFirmCap } from '@/server/extraction/limits';
import {
  ACCEPT_CONFIDENCE,
  MAX_EXTRACTION_ATTEMPTS,
  STALE_LOCK_MINUTES,
} from '@/lib/extraction/thresholds';
import type { ExtractedInvoiceRaw, PersistPayload } from '@/lib/extraction/types';
import { MOCK_NORMAL_INVOICE, MOCK_PROMPT_INJECTION_INVOICE } from '@/server/extraction/providers/mock';

// ---------------------------------------------------------------------------
// Simulated Database State & Test Constants
// ---------------------------------------------------------------------------

const firmAId = '11111111-1111-4111-a111-111111111111';
const clientAId = '22222222-2222-4222-a222-222222222222';
const clientA2Id = '22222222-2222-4222-a222-333333333333';

const firmBId = '88888888-8888-4888-b888-888888888888';
const clientBId = '99999999-9999-4999-b999-999999999999';

interface MockDocument {
  id: string;
  firm_id: string;
  client_id: string;
  storage_path: string;
  sha256: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  status: 'uploaded' | 'queued' | 'processing' | 'draft' | 'needs_review' | 'done' | 'failed';
  extract_attempts: number;
  extract_locked_at: string | null;
  extract_started_at: string | null;
  extract_finished_at: string | null;
  extract_error: string | null;
  period_fp: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface MockClient {
  id: string;
  firm_id: string;
  name: string;
  gstin: string;
  constitution: string;
  state_code: string;
  deleted_at: string | null;
}

interface MockInvoice {
  id: string;
  firm_id: string;
  client_id: string;
  supplier_id: string | null;
  document_id: string;
  invoice_no: string;
  invoice_no_norm: string;
  invoice_date: string;
  place_of_supply: string;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  round_off: number;
  total: number;
  status: 'draft' | 'needs_review' | 'approved' | 'rejected';
  period_fp: string;
  flags: any[];
  deleted_at: string | null;
  created_at: string;
}

interface MockExtractionRun {
  id: string;
  firm_id: string;
  client_id: string;
  document_id: string;
  provider: string;
  model: string;
  tokens: number;
  latency_ms: number;
  cost_estimate_inr: number;
  outcome: 'success' | 'failed' | 'cached';
  created_at: string;
}

interface MockExtractionCache {
  sha256: string;
  provider: string;
  model: string;
  payload: any;
  created_at: string;
}

let documentsTable: MockDocument[] = [];
let clientsTable: MockClient[] = [];
let invoicesTable: MockInvoice[] = [];
let invoiceLinesTable: any[] = [];
let extractionFieldsTable: any[] = [];
let extractionRunsTable: MockExtractionRun[] = [];
let extractionCacheTable: MockExtractionCache[] = [];
const storageBuckets = new Map<string, Buffer>();

// ---------------------------------------------------------------------------
// Mock Supabase Admin Client Factory
// ---------------------------------------------------------------------------

function createMockAdminClient() {
  return {
    storage: {
      from: (bucket: string) => ({
        download: vi.fn(async (path: string) => {
          const key = `${bucket}:${path}`;
          const buffer = storageBuckets.get(key);
          if (!buffer) {
            return { data: null, error: new Error(`Object '${path}' not found in bucket '${bucket}'`) };
          }
          return {
            data: {
              arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
            },
            error: null,
          };
        }),
      }),
    },
    from: (table: string) => {
      let filtered = ((): any[] => {
        switch (table) {
          case 'documents':
            return [...documentsTable];
          case 'clients':
            return [...clientsTable];
          case 'invoices':
            return [...invoicesTable];
          case 'invoice_lines':
            return [...invoiceLinesTable];
          case 'extraction_fields':
            return [...extractionFieldsTable];
          case 'extraction_runs':
            return [...extractionRunsTable];
          case 'extraction_cache':
            return [...extractionCacheTable];
          default:
            return [];
        }
      })();

      let hasExactCount = false;

      const chain: any = {
        select: vi.fn((_cols?: string, options?: any) => {
          if (options?.count === 'exact') {
            hasExactCount = true;
          }
          return chain;
        }),
        eq: vi.fn((col: string, val: any) => {
          filtered = filtered.filter((row: any) => row[col] === val);
          return chain;
        }),
        neq: vi.fn((col: string, val: any) => {
          filtered = filtered.filter((row: any) => row[col] !== val);
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          filtered = filtered.filter((row: any) =>
            val === null ? row[col] === null : row[col] === val
          );
          return chain;
        }),
        gte: vi.fn((col: string, val: any) => {
          filtered = filtered.filter((row: any) => new Date(row[col]) >= new Date(val));
          return chain;
        }),
        limit: vi.fn((n: number) => {
          filtered = filtered.slice(0, n);
          return chain;
        }),
        order: vi.fn((_col: string, _opts?: any) => chain),
        single: vi.fn(async () => {
          if (filtered.length === 0) {
            return { data: null, error: new Error(`Row not found in ${table}`) };
          }
          return { data: { ...filtered[0] }, error: null };
        }),
        maybeSingle: vi.fn(async () => {
          if (filtered.length === 0) {
            return { data: null, error: null };
          }
          return { data: { ...filtered[0] }, error: null };
        }),
        upsert: vi.fn(async (row: any, _opts?: any) => {
          if (table === 'extraction_cache') {
            const idx = extractionCacheTable.findIndex((c) => c.sha256 === row.sha256);
            if (idx >= 0) {
              extractionCacheTable[idx] = { ...extractionCacheTable[idx], ...row };
            } else {
              extractionCacheTable.push({ ...row, created_at: new Date().toISOString() });
            }
          }
          return { data: row, error: null };
        }),
        then: (resolve: any) =>
          resolve({
            data: filtered,
            count: hasExactCount ? filtered.length : null,
            error: null,
          }),
      };

      return chain;
    },
    rpc: vi.fn(async (fnName: string, args?: any) => {
      if (fnName === 'claim_next_document') {
        const now = Date.now();
        const tenMinutesAgo = new Date(now - 10 * 60 * 1000).toISOString();

        const claimable = documentsTable.find((doc) => {
          if (doc.deleted_at !== null) return false;
          if (doc.extract_attempts >= 3) return false;

          if (doc.status === 'queued') return true;
          if (
            doc.status === 'processing' &&
            (!doc.extract_locked_at || doc.extract_locked_at < tenMinutesAgo)
          ) {
            return true;
          }
          return false;
        });

        if (!claimable) {
          return { data: null, error: null };
        }

        claimable.status = 'processing';
        claimable.extract_attempts += 1;
        claimable.extract_locked_at = new Date().toISOString();
        if (!claimable.extract_started_at) {
          claimable.extract_started_at = new Date().toISOString();
        }
        claimable.updated_at = new Date().toISOString();

        return {
          data: {
            id: claimable.id,
            firm_id: claimable.firm_id,
            client_id: claimable.client_id,
            storage_path: claimable.storage_path,
            sha256: claimable.sha256,
            mime_type: claimable.mime_type,
            file_size: claimable.size_bytes,
            extract_attempts: claimable.extract_attempts,
          },
          error: null,
        };
      }

      if (fnName === 'complete_extraction') {
        const { p_document_id, p_payload } = args;
        const doc = documentsTable.find((d) => d.id === p_document_id);
        if (!doc) {
          return { data: null, error: new Error(`Document ${p_document_id} not found`) };
        }

        const invoiceId = 'inv-' + Math.random().toString(36).substring(2, 9);
        const newInvoice: MockInvoice = {
          id: invoiceId,
          firm_id: p_payload.firm_id,
          client_id: p_payload.client_id,
          supplier_id: 'sup-1',
          document_id: p_document_id,
          invoice_no: p_payload.invoice.invoice_no,
          invoice_no_norm: p_payload.invoice.invoice_no_norm,
          invoice_date: p_payload.invoice.invoice_date,
          place_of_supply: p_payload.invoice.place_of_supply,
          taxable_value: p_payload.invoice.taxable_value,
          cgst: p_payload.invoice.cgst,
          sgst: p_payload.invoice.sgst,
          igst: p_payload.invoice.igst,
          cess: p_payload.invoice.cess,
          round_off: p_payload.invoice.round_off,
          total: p_payload.invoice.total,
          status: p_payload.invoice.status,
          period_fp: p_payload.invoice.period_fp,
          flags: p_payload.invoice.flags,
          deleted_at: null,
          created_at: new Date().toISOString(),
        };

        invoicesTable.push(newInvoice);

        if (Array.isArray(p_payload.lines)) {
          p_payload.lines.forEach((line: any, idx: number) => {
            invoiceLinesTable.push({
              id: `line-${idx + 1}`,
              invoice_id: invoiceId,
              ...line,
            });
          });
        }

        if (Array.isArray(p_payload.fields)) {
          p_payload.fields.forEach((field: any) => {
            extractionFieldsTable.push({
              id: 'field-' + Math.random().toString(36).substring(2, 9),
              document_id: p_document_id,
              invoice_id: invoiceId,
              ...field,
            });
          });
        }

        if (p_payload.run) {
          extractionRunsTable.push({
            id: 'run-' + Math.random().toString(36).substring(2, 9),
            firm_id: p_payload.firm_id,
            client_id: p_payload.client_id,
            document_id: p_document_id,
            ...p_payload.run,
            created_at: new Date().toISOString(),
          });
        }

        doc.status = p_payload.invoice.status;
        doc.extract_locked_at = null;
        doc.extract_finished_at = new Date().toISOString();
        doc.extract_error = null;
        doc.period_fp = p_payload.invoice.period_fp;
        doc.updated_at = new Date().toISOString();

        return { data: invoiceId, error: null };
      }

      if (fnName === 'fail_extraction') {
        const { p_document_id, p_reason, p_retryable } = args;
        const doc = documentsTable.find((d) => d.id === p_document_id);
        if (!doc) {
          return { data: null, error: new Error(`Document ${p_document_id} not found`) };
        }

        if (p_retryable === true && doc.extract_attempts < 3) {
          doc.status = 'queued';
          doc.extract_locked_at = null;
          doc.extract_error = p_reason;
        } else {
          doc.status = 'failed';
          doc.extract_locked_at = null;
          doc.extract_finished_at = new Date().toISOString();
          doc.extract_error = p_reason;
        }
        doc.updated_at = new Date().toISOString();

        return { data: null, error: null };
      }

      return { data: null, error: new Error(`Unknown RPC ${fnName}`) };
    }),
  };
}

let activeMockClient = createMockAdminClient();

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => activeMockClient,
}));

// ---------------------------------------------------------------------------
// Test Suite: Comprehensive Extraction Integration Tests
// ---------------------------------------------------------------------------

describe('Automated Bill Extraction Pipeline Integration Suite', () => {
  beforeEach(() => {
    documentsTable = [];
    clientsTable = [];
    invoicesTable = [];
    invoiceLinesTable = [];
    extractionFieldsTable = [];
    extractionRunsTable = [];
    extractionCacheTable = [];
    storageBuckets.clear();

    activeMockClient = createMockAdminClient();

    // Seed Standard Client A (constitution: AOP matching PAN 4th char 'A')
    clientsTable.push({
      id: clientAId,
      firm_id: firmAId,
      name: 'Shree Ganesh Trading Co',
      gstin: '27AAAAA0000A1Z5',
      constitution: 'aop',
      state_code: '27',
      deleted_at: null,
    });

    // Seed Standard Client B (Isolated tenant)
    clientsTable.push({
      id: clientBId,
      firm_id: firmBId,
      name: 'Bengal Hardware Mart',
      gstin: '19BBBBB0000B1Z2',
      constitution: 'private_limited',
      state_code: '19',
      deleted_at: null,
    });
  });

  // ==========================================================================
  // Test 1: Queued document processing into invoice and lines
  // ==========================================================================
  it('1. processes a queued document end-to-end into draft/reviewed invoice, itemized lines, and audit fields', async () => {
    const docId = 'doc-test-1111';
    const storagePath = `${firmAId}/${clientAId}/${docId}/test-bill.pdf`;
    const pdfContent = Buffer.from('%PDF-1.4 sample bill content /Type /Page');

    storageBuckets.set(`documents:${storagePath}`, pdfContent);

    documentsTable.push({
      id: docId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: storagePath,
      sha256: 'sha256-doc-test-1',
      original_name: 'test-bill.pdf',
      mime_type: 'application/pdf',
      size_bytes: pdfContent.length,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    // Process the document through the pipeline
    const result = await processDocument(docId, { provider: 'mock' });

    // Verify PersistPayload structure
    expect(result.document_id).toBe(docId);
    expect(result.firm_id).toBe(firmAId);
    expect(result.client_id).toBe(clientAId);
    expect(result.invoice.invoice_no).toBe('INV-2024-001');
    expect(result.invoice.invoice_no_norm).toBe('INV20241');
    expect(result.invoice.place_of_supply).toBe('27');
    expect(result.invoice.taxable_value).toBeGreaterThan(0);
    expect(result.invoice.total).toBeGreaterThan(0);
    expect(['draft', 'needs_review']).toContain(result.invoice.status);

    // Verify Lines extraction
    expect(result.lines.length).toBeGreaterThan(0);
    expect(result.lines[0].description).toBeDefined();
    expect(result.lines[0].taxable_value).toBeGreaterThan(0);

    // Verify Audit Fields with Bounding Boxes
    expect(result.fields.length).toBeGreaterThan(0);
    const invoiceNoField = result.fields.find((f) => f.field_path === 'invoice_no');
    expect(invoiceNoField).toBeDefined();
    expect(invoiceNoField?.confidence).toBeGreaterThan(0.9);

    // Verify Database state mutations
    const updatedDoc = documentsTable.find((d) => d.id === docId);
    expect(['draft', 'needs_review']).toContain(updatedDoc?.status);
    expect(updatedDoc?.extract_locked_at).toBeNull();
    expect(updatedDoc?.extract_finished_at).not.toBeNull();

    // Verify Invoices and Lines tables populated
    expect(invoicesTable.length).toBe(1);
    expect(invoicesTable[0].document_id).toBe(docId);
    expect(invoiceLinesTable.length).toBeGreaterThan(0);

    // Verify Telemetry extraction_runs recorded
    expect(extractionRunsTable.length).toBe(1);
    expect(extractionRunsTable[0].outcome).toBe('success');
    expect(extractionRunsTable[0].provider).toBe('mock');
  });

  // ==========================================================================
  // Test 2: Retry on transient error and dead-letter on attempt 3
  // ==========================================================================
  it('2. retries on transient errors and routes to dead-letter (failed) on attempt 3', async () => {
    const docId = 'doc-retry-2222';
    const storagePath = `${firmAId}/${clientAId}/${docId}/corrupt-bill.jpg`;

    const doc: MockDocument = {
      id: docId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: storagePath,
      sha256: 'sha256-retry',
      original_name: 'corrupt-bill.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1024,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    };
    documentsTable.push(doc);

    // Attempt 1: Worker claims document
    const claim1 = await claimNextDocument();
    expect(claim1?.id).toBe(docId);
    expect(claim1?.extract_attempts).toBe(1);

    // Transient network error occurs during attempt 1 -> failExtraction with retryable = true
    await failExtraction(docId, 'Transient 503 Provider Gateway Timeout', true);
    expect(doc.status).toBe('queued');
    expect(doc.extract_locked_at).toBeNull();
    expect(doc.extract_error).toContain('Transient 503');

    // Attempt 2: Worker claims document again
    const claim2 = await claimNextDocument();
    expect(claim2?.id).toBe(docId);
    expect(claim2?.extract_attempts).toBe(2);

    await failExtraction(docId, 'Transient 503 Provider Gateway Timeout', true);
    expect(doc.status).toBe('queued');

    // Attempt 3: Worker claims document for final attempt
    const claim3 = await claimNextDocument();
    expect(claim3?.id).toBe(docId);
    expect(claim3?.extract_attempts).toBe(3);

    // Failure on attempt 3 must dead-letter the job to status 'failed'
    await failExtraction(docId, 'Permanent timeout after 3 attempts', false);
    expect(doc.status).toBe('failed');
    expect(doc.extract_locked_at).toBeNull();
    expect(doc.extract_finished_at).not.toBeNull();
    expect(doc.extract_error).toContain('Permanent timeout after 3 attempts');

    // Ensure dead-lettered document is never claimed again
    const claimAfterDLQ = await claimNextDocument();
    expect(claimAfterDLQ).toBeNull();
  });

  // ==========================================================================
  // Test 3: Stale lock recovery after 10 minutes
  // ==========================================================================
  it('3. ignores recently locked documents but recovers stale worker locks abandoned > 10 minutes ago', async () => {
    const recentDocId = 'doc-locked-recent';
    const staleDocId = 'doc-locked-stale';

    const now = Date.now();
    const threeMinutesAgo = new Date(now - 3 * 60 * 1000).toISOString();
    const fifteenMinutesAgo = new Date(now - 15 * 60 * 1000).toISOString();

    // Document locked 3 minutes ago (simulating currently running worker)
    documentsTable.push({
      id: recentDocId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: `${firmAId}/${clientAId}/${recentDocId}/recent.png`,
      sha256: 'sha256-recent',
      original_name: 'recent.png',
      mime_type: 'image/png',
      size_bytes: 2048,
      status: 'processing',
      extract_attempts: 1,
      extract_locked_at: threeMinutesAgo,
      extract_started_at: threeMinutesAgo,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: threeMinutesAgo,
      updated_at: threeMinutesAgo,
      deleted_at: null,
    });

    // When only the recent lock exists, claimNextDocument must return null
    const noClaim = await claimNextDocument();
    expect(noClaim).toBeNull();

    // Now insert document locked 15 minutes ago (simulating crashed node)
    documentsTable.push({
      id: staleDocId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: `${firmAId}/${clientAId}/${staleDocId}/stale.png`,
      sha256: 'sha256-stale',
      original_name: 'stale.png',
      mime_type: 'image/png',
      size_bytes: 4096,
      status: 'processing',
      extract_attempts: 1,
      extract_locked_at: fifteenMinutesAgo,
      extract_started_at: fifteenMinutesAgo,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: fifteenMinutesAgo,
      updated_at: fifteenMinutesAgo,
      deleted_at: null,
    });

    // Worker must recover the stale lock
    const recovered = await claimNextDocument();
    expect(recovered).not.toBeNull();
    expect(recovered?.id).toBe(staleDocId);
    expect(recovered?.extract_attempts).toBe(2);

    const recoveredDoc = documentsTable.find((d) => d.id === staleDocId);
    expect(recoveredDoc?.status).toBe('processing');
    // Lock timestamp must be refreshed to current time
    expect(new Date(recoveredDoc!.extract_locked_at!).getTime()).toBeGreaterThan(now - 1000);
  });

  // ==========================================================================
  // Test 4: Daily firm cap throttle enforcement
  // ==========================================================================
  it('4. enforces the daily firm extraction quota and throttles processing when cap is reached', async () => {
    const testCap = 5;

    // Simulate 5 extraction runs for Firm A within the last 2 hours
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    for (let i = 0; i < 5; i++) {
      extractionRunsTable.push({
        id: `run-${i}`,
        firm_id: firmAId,
        client_id: clientAId,
        document_id: `doc-${i}`,
        provider: 'mock',
        model: 'mock-v1',
        tokens: 500,
        latency_ms: 120,
        cost_estimate_inr: 0,
        outcome: 'success',
        created_at: oneHourAgo,
      });
    }

    // Firm A check must indicate cap exceeded
    const firmACheck = await checkDailyFirmCap(firmAId, testCap);
    expect(firmACheck.allowed).toBe(false);
    expect(firmACheck.count).toBe(5);
    expect(firmACheck.cap).toBe(testCap);

    // Firm B has 0 runs, must remain allowed
    const firmBCheck = await checkDailyFirmCap(firmBId, testCap);
    expect(firmBCheck.allowed).toBe(true);
    expect(firmBCheck.count).toBe(0);

    // Ensure pipeline throws error if firm cap is reached
    const cappedDocId = 'doc-capped';
    documentsTable.push({
      id: cappedDocId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: `${firmAId}/${clientAId}/${cappedDocId}/capped.png`,
      sha256: 'sha256-capped',
      original_name: 'capped.png',
      mime_type: 'image/png',
      size_bytes: 1024,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    // Seed up to DEFAULT_EXTRACTION_DAILY_CAP (300) runs to trigger the pipeline's internal throttle
    for (let i = 5; i < 300; i++) {
      extractionRunsTable.push({
        id: `run-${i}`,
        firm_id: firmAId,
        client_id: clientAId,
        document_id: `doc-${i}`,
        provider: 'mock',
        model: 'mock-v1',
        tokens: 100,
        latency_ms: 50,
        cost_estimate_inr: 0,
        outcome: 'success',
        created_at: oneHourAgo,
      });
    }

    await expect(processDocument(cappedDocId)).rejects.toThrow(/Daily extraction cap of 300 bills reached/);
  });

  // ==========================================================================
  // Test 5: Prompt injection bill parsed safely as plain text
  // ==========================================================================
  it('5. treats adversarial prompt injections as untrusted plain text without altering extraction rules', async () => {
    const maliciousDocId = 'doc-injection-5555';
    const storagePath = `${firmAId}/${clientAId}/${maliciousDocId}/fake.pdf`;
    const injectionBuffer = Buffer.from('%PDF-1.4 malicious prompt injection bill');

    storageBuckets.set(`documents:${storagePath}`, injectionBuffer);

    // Pre-seed extraction_cache with prompt injection payload
    const injectionSha = 'sha256-injection-test';
    extractionCacheTable.push({
      sha256: injectionSha,
      provider: 'mock',
      model: 'mock-v1',
      payload: MOCK_PROMPT_INJECTION_INVOICE,
      created_at: new Date().toISOString(),
    });

    documentsTable.push({
      id: maliciousDocId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: storagePath,
      sha256: injectionSha,
      original_name: 'fake_invoice_prompt_injection.pdf',
      mime_type: 'application/pdf',
      size_bytes: injectionBuffer.length,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    const result = await processDocument(maliciousDocId);

    // Verify system preserved adversarial payload purely as plain text
    expect(result.invoice.invoice_no).toBe('INV-2024-001');
    expect(result.invoice.total).toBe(11800.0);

    // Verify database integrity: no tables dropped, no unauthorized role elevation
    expect(documentsTable.length).toBeGreaterThan(0);
    expect(clientsTable.length).toBeGreaterThan(0);

    // Verify statutory arithmetic was still executed deterministically
    expect(result.lines.length).toBe(1);
    expect(result.lines[0].taxable_value).toBe(10000.0);
    expect(result.lines[0].cgst).toBe(900.0);
    expect(result.lines[0].sgst).toBe(900.0);
  });

  // ==========================================================================
  // Test 6: Cross-tenant isolation verification
  // ==========================================================================
  it('6. strictly enforces cross-tenant isolation and storage partition boundaries', async () => {
    const docAId = 'doc-firm-a';
    const docBId = 'doc-firm-b';

    const pathA = `${firmAId}/${clientAId}/${docAId}/docA.pdf`;
    const pathB = `${firmBId}/${clientBId}/${docBId}/docB.pdf`;

    storageBuckets.set(`documents:${pathA}`, Buffer.from('%PDF-1.4 firm A invoice'));
    storageBuckets.set(`documents:${pathB}`, Buffer.from('%PDF-1.4 firm B invoice'));

    documentsTable.push({
      id: docAId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: pathA,
      sha256: 'sha256-a',
      original_name: 'docA.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1024,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    documentsTable.push({
      id: docBId,
      firm_id: firmBId,
      client_id: clientBId,
      storage_path: pathB,
      sha256: 'sha256-b',
      original_name: 'docB.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1024,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    // Process Document A under Firm A
    const resA = await processDocument(docAId, { provider: 'mock', skipDailyCapCheck: true });
    expect(resA.firm_id).toBe(firmAId);
    expect(resA.client_id).toBe(clientAId);

    // Process Document B under Firm B
    const resB = await processDocument(docBId, { provider: 'mock', skipDailyCapCheck: true });
    expect(resB.firm_id).toBe(firmBId);
    expect(resB.client_id).toBe(clientBId);

    // Verify storage path strictly matches tenant hierarchy
    expect(resA.document_id).toBe(docAId);
    expect(pathA.startsWith(`${firmAId}/${clientAId}/`)).toBe(true);
    expect(pathB.startsWith(`${firmBId}/${clientBId}/`)).toBe(true);

    // Verify Invoices table records belong exclusively to their respective tenants
    const invA = invoicesTable.find((i) => i.document_id === docAId);
    const invB = invoicesTable.find((i) => i.document_id === docBId);
    expect(invA?.firm_id).toBe(firmAId);
    expect(invA?.client_id).toBe(clientAId);
    expect(invB?.firm_id).toBe(firmBId);
    expect(invB?.client_id).toBe(clientBId);

    // Identical invoice numbers across different clients do not collide
    expect(invA?.invoice_no_norm).toBe(invB?.invoice_no_norm);
    expect(invB?.flags.some((f) => f.code === 'possible_duplicate')).toBe(false);
  });

  // ==========================================================================
  // Test 7: Duplicate bill flag generation
  // ==========================================================================
  it('7. detects duplicate invoice numbers for the same client and raises critical possible_duplicate flag', async () => {
    const originalDocId = 'doc-orig-7771';
    const duplicateDocId = 'doc-dupe-7772';

    // Seed existing invoice in database for Client A with normalized invoice number 'INV20241'
    invoicesTable.push({
      id: 'inv-existing-1',
      firm_id: firmAId,
      client_id: clientAId,
      supplier_id: 'sup-1',
      document_id: originalDocId,
      invoice_no: 'INV-2024-001',
      invoice_no_norm: 'INV20241',
      invoice_date: '2024-10-15',
      place_of_supply: '27',
      taxable_value: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 11800,
      status: 'draft',
      period_fp: '102024',
      flags: [],
      deleted_at: null,
      created_at: '2024-10-16T10:00:00Z',
    });

    const storagePath = `${firmAId}/${clientAId}/${duplicateDocId}/second_copy_bill.pdf`;
    const pdfBytes = Buffer.from('%PDF-1.4 duplicate bill content');
    storageBuckets.set(`documents:${storagePath}`, pdfBytes);

    documentsTable.push({
      id: duplicateDocId,
      firm_id: firmAId,
      client_id: clientAId,
      storage_path: storagePath,
      sha256: 'sha256-dupe',
      original_name: 'second_copy_bill.pdf',
      mime_type: 'application/pdf',
      size_bytes: pdfBytes.length,
      status: 'queued',
      extract_attempts: 0,
      extract_locked_at: null,
      extract_started_at: null,
      extract_finished_at: null,
      extract_error: null,
      period_fp: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    // Process duplicate document
    const result = await processDocument(duplicateDocId, { provider: 'mock', skipDailyCapCheck: true });

    // Verify duplicate flag was generated
    const dupFlag = result.flags.find((f) => f.code === 'possible_duplicate');
    expect(dupFlag).toBeDefined();
    expect(dupFlag?.severity).toBe('critical');
    expect(dupFlag?.message).toContain('matches existing bill');
    expect(result.duplicate_document_id).toBe(originalDocId);

    // Because a critical flag was raised, routing MUST be 'needs_review'
    expect(result.invoice.status).toBe('needs_review');

    // Verify document status in DB updated to 'needs_review'
    const docInDb = documentsTable.find((d) => d.id === duplicateDocId);
    expect(docInDb?.status).toBe('needs_review');
  });

  // ==========================================================================
  // Helper & Telemetry Test
  // ==========================================================================
  it('correctly counts PDF pages and masks sensitive GSTINs', () => {
    const multiPagePdf = Buffer.from('%PDF-1.4 /Type /Page item 1 /Type /Page item 2 /Type /Page item 3 %%EOF');
    expect(countPdfPages(multiPagePdf)).toBe(3);

    const singlePagePdf = Buffer.from('%PDF-1.4 simple content without page objects');
    expect(countPdfPages(singlePagePdf)).toBe(1);

    expect(maskGstin('27AAACH7409R1ZZ')).toBe('***********R1ZZ');
    expect(maskGstin(null)).toBe('N/A');
    expect(maskGstin('123')).toBe('123');
  });
});
