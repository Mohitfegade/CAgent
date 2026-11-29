import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import {
  ACCEPT_CONFIDENCE,
  MAX_PDF_PAGES,
} from '@/lib/extraction/thresholds';
import type {
  ExtractedInvoiceRaw,
  FieldWithEvidence,
  PersistFieldRecordPayload,
  PersistLineItemPayload,
  PersistPayload,
  ValidationFlag,
} from '@/lib/extraction/types';
import { calculateOverallConfidence } from '@/lib/extraction/confidence';
import {
  normalizeInvoiceDate,
  parseIndianNumber,
  suggestGstinRepair,
} from '@/lib/extraction/normalize';
import { normalizeInvoiceNo } from '@/lib/gstr2b/normalize';
import {
  deduplicateFlags,
  hasCriticalFlags,
  validateInvoice,
} from '@/lib/extraction/validate';
import { validateGstin, calculateGstinChecksum } from '@/lib/gst/gstin';
import {
  getExtractionProvider,
  resolveProvider,
  type ExtractionProvider,
} from './providers';
import { parseExtractionResponse } from './parse';
import {
  buildExtractionPrompt,
  buildExtractionRetryPrompt,
} from './prompt';
import { extractedInvoiceRawSchema } from './schema';
import { checkDailyFirmCap } from './limits';
import { isDemoSafeModeActive, getDemoSafeCachedResult } from './demo-safe';
import { extractWithOfflineFallback } from './offline-fallback';

export type ValidationFlagWithSuggestion = ValidationFlag & {
  suggestion?: string;
};

export interface PipelinePersistPayload extends PersistPayload {
  flags: ValidationFlagWithSuggestion[];
  suggestions?: {
    supplier_gstin?: string;
  };
  method?: string;
  offline_fallback?: boolean;
  low_confidence?: boolean;
  needs_review?: boolean;
}

export interface ProcessDocumentOptions {
  provider?: string;
  model?: string;
  skipDailyCapCheck?: boolean;
  currentDate?: Date | string;
  rawText?: string;
  offlineFallback?: boolean;
}

/**
 * Counts the number of pages in a PDF buffer by looking for /Type /Page objects.
 */
export function countPdfPages(buffer: Buffer): number {
  try {
    const text = buffer.toString('binary');
    const matches = text.match(/\/Type\s*\/Page\b/g);
    return matches ? matches.length : 1;
  } catch {
    return 1;
  }
}

/**
 * Extracts plain text layer from a PDF or raw document buffer for offline fallback.
 */
export function extractRawTextFromBuffer(buffer: Buffer, _mimeType?: string): string {
  try {
    const raw = buffer.toString('utf-8');
    if (buffer.subarray(0, 5).toString() === '%PDF-') {
      const textChunks: string[] = [];
      const btEtRegex = /BT\s*([\s\S]*?)\s*ET/g;
      let match: RegExpExecArray | null;
      while ((match = btEtRegex.exec(raw)) !== null) {
        const block = match[1];
        const tjRegex = /\(([^)]*)\)\s*Tj/g;
        let tjMatch: RegExpExecArray | null;
        while ((tjMatch = tjRegex.exec(block)) !== null) {
          textChunks.push(tjMatch[1]);
        }
        const tjArrayRegex = /\[(.*?)\]\s*TJ/g;
        let tjArrMatch: RegExpExecArray | null;
        while ((tjArrMatch = tjArrayRegex.exec(block)) !== null) {
          const innerTj = /\(([^)]*)\)/g;
          let innerMatch: RegExpExecArray | null;
          let combined = '';
          while ((innerMatch = innerTj.exec(tjArrMatch[1])) !== null) {
            combined += innerMatch[1];
          }
          if (combined) textChunks.push(combined);
        }
      }
      if (textChunks.length > 0) {
        return textChunks.join('\n');
      }
      // Printable ASCII/UTF-8 lines fallback
      const printable = raw.replace(/[^\x20-\x7E\n\r\t]/g, ' ');
      const lines = printable
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 3 && /[a-zA-Z0-9]/.test(l));
      if (lines.length > 0) {
        return lines.join('\n');
      }
    }
    return raw;
  } catch {
    return buffer.toString('utf-8');
  }
}

/**
 * Masks a GSTIN string to preserve privacy in audit logs.
 * Only the last 4 characters are preserved (e.g. `***********71ZZ`).
 */
export function maskGstin(gstin?: string | null): string {
  if (!gstin) return 'N/A';
  const clean = gstin.trim();
  if (clean.length <= 4) return clean;
  return '*'.repeat(clean.length - 4) + clean.slice(-4);
}

/**
 * Estimates LLM token cost in Indian Rupees (INR).
 */
function estimateCostInr(
  tokens?: { prompt: number; completion: number },
  provider: string = 'mock'
): number {
  if (!tokens || provider === 'mock') return 0;
  const promptTokens = tokens.prompt || 0;
  const completionTokens = tokens.completion || 0;
  const cost = (promptTokens / 1000) * 0.0062 + (completionTokens / 1000) * 0.025;
  return Math.round(cost * 10000) / 10000;
}

/**
 * Helper to record field evidence and bounding boxes into PersistFieldRecordPayload.
 */
function addFieldPayload(
  fields: PersistFieldRecordPayload[],
  fieldPath: string,
  fieldObj?: FieldWithEvidence<unknown>,
  modelVersion: string = 'vision-extractor'
): void {
  if (!fieldObj) return;
  fields.push({
    field_path: fieldPath,
    ai_initial_value: fieldObj.value != null ? String(fieldObj.value) : null,
    confidence: typeof fieldObj.confidence === 'number' ? fieldObj.confidence : 1.0,
    evidence_text: fieldObj.evidence_text ?? null,
    bbox: fieldObj.bbox ?? null,
    model_version: modelVersion,
  });
}

/**
 * Core end-to-end extraction pipeline for a single purchase bill document.
 *
 * Pipeline sequence:
 * 1. Retrieve document metadata using service-role client.
 * 2. Check daily firm extraction cap.
 * 3. Cache check: query extraction_cache using document.sha256.
 * 4. Cache miss: download buffer, check PDF page count, run VisionExtractor, parse JSON.
 * 5. Run normalizers (numbers, dates, text).
 * 6. Run validators (arithmetic, gst-fields, consistency).
 * 7. Check duplicate invoice number against client's existing invoices.
 * 8. Compute overall confidence score.
 * 9. Determine routing status ('draft' vs 'needs_review').
 * 10. Persist atomically via RPC `complete_extraction`.
 * 11. Write payload to extraction_cache on success.
 */
async function runExtractorWithParseRetry(
  extractor: ExtractionProvider,
  params: {
    buffer: Buffer;
    mimeType: string;
    fileName: string;
    prompt: string;
    model?: string;
  }
): Promise<{
  raw: ExtractedInvoiceRaw;
  provider: string;
  model: string;
  tokens?: { prompt: number; completion: number };
  latencyMs: number;
}> {
  const startTime = Date.now();
  const extractResult = await extractor.extract({
    buffer: params.buffer,
    mimeType: params.mimeType,
    fileName: params.fileName,
    prompt: params.prompt,
    schema: extractedInvoiceRawSchema,
    model: params.model,
  });

  let tokens = extractResult.tokens;

  try {
    const raw = parseExtractionResponse(extractResult.rawText);
    return {
      raw,
      provider: extractResult.provider,
      model: extractResult.model,
      tokens,
      latencyMs: Date.now() - startTime,
    };
  } catch (parseErr) {
    try {
      const retryPrompt = buildExtractionRetryPrompt(
        extractResult.rawText,
        parseErr instanceof Error ? parseErr.message : String(parseErr)
      );
      const retryResult = await extractor.extract({
        buffer: params.buffer,
        mimeType: params.mimeType,
        fileName: params.fileName,
        prompt: retryPrompt,
        schema: extractedInvoiceRawSchema,
        model: params.model,
      });
      const raw = parseExtractionResponse(retryResult.rawText);
      if (retryResult.tokens) {
        tokens = {
          prompt: (tokens?.prompt || 0) + retryResult.tokens.prompt,
          completion: (tokens?.completion || 0) + retryResult.tokens.completion,
        };
      }
      return {
        raw,
        provider: retryResult.provider,
        model: retryResult.model,
        tokens,
        latencyMs: Date.now() - startTime,
      };
    } catch {
      // Second failure rethrows original parse error
      throw parseErr;
    }
  }
}

export async function processDocument(
  documentId: string,
  options?: ProcessDocumentOptions
): Promise<PipelinePersistPayload> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAdminClient<any>();

  // 1. Retrieve document metadata
  const { data: doc, error: docError } = await supabase
    .from('documents')
    .select('id, firm_id, client_id, kind, storage_path, sha256, original_name, mime_type, status, extract_attempts')
    .eq('id', documentId)
    .single();

  if (docError || !doc) {
    throw new Error(`Document ${documentId} not found or inaccessible: ${docError?.message ?? 'No record'}`);
  }

  // Enforce purchase_bill kind & canonical tenant storage_path prefix before cache or storage access
  if (doc.kind !== undefined && doc.kind !== null && doc.kind !== 'purchase_bill') {
    throw new Error(`Document ${documentId} has unsupported kind '${doc.kind}' for bill extraction`);
  }

  const expectedPathPrefix = `${doc.firm_id}/${doc.client_id}/${doc.id}`;
  if (
    typeof doc.storage_path !== 'string' ||
    (doc.storage_path !== expectedPathPrefix &&
      !doc.storage_path.startsWith(`${expectedPathPrefix}/`))
  ) {
    throw new Error(
      `Security violation: document ${documentId} storage_path does not match expected firm/client/document prefix`
    );
  }

  // Retrieve client context (GSTIN, constitution, state code)
  const { data: client } = await supabase
    .from('clients')
    .select('id, name, gstin, constitution, state_code')
    .eq('id', doc.client_id)
    .single();

  // 2. Check Daily Firm Cap
  if (!options?.skipDailyCapCheck) {
    const dailyCap = await checkDailyFirmCap(doc.firm_id);
    if (!dailyCap.allowed) {
      throw new Error(`Daily extraction cap of ${dailyCap.cap} bills reached for firm ${doc.firm_id}`);
    }
  }

  let raw: ExtractedInvoiceRaw | null = null;
  let outcome: 'success' | 'cached' = 'success';
  let runProvider: string = 'mock';
  let runModel: string = 'mock-v1';
  let tokens: { prompt: number; completion: number } | undefined;
  let latencyMs = 0;
  let isMultipageTruncated = false;

  // 3. Cache Check
  if (doc.sha256) {
    const { data: cached } = await supabase
      .from('extraction_cache')
      .select('payload, provider, model')
      .eq('sha256', doc.sha256)
      .maybeSingle();

    if (cached && cached.payload) {
      raw = cached.payload as ExtractedInvoiceRaw;
      outcome = 'cached';
      runProvider = cached.provider || 'cached';
      runModel = cached.model || 'cached';
    }
  }

  // 4. Cache Miss -> VisionExtractor
  if (!raw) {
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from('documents')
      .download(doc.storage_path);

    if (downloadError || !fileBlob) {
      throw new Error(
        `Failed to download document from storage path '${doc.storage_path}': ${downloadError?.message ?? 'Empty file'}`
      );
    }

    const buffer = Buffer.from(await fileBlob.arrayBuffer());

    // Check PDF page count
    const isPdf =
      doc.mime_type === 'application/pdf' ||
      doc.original_name?.toLowerCase().endsWith('.pdf') ||
      buffer.subarray(0, 5).toString() === '%PDF-';

    if (isPdf) {
      const pageCount = countPdfPages(buffer);
      if (pageCount > MAX_PDF_PAGES) {
        isMultipageTruncated = true;
      }
    }

    const effectiveProvider = resolveProvider(options?.provider);
    const extractor = getExtractionProvider(effectiveProvider);
    let prompt = buildExtractionPrompt({
      clientGstin: client?.gstin,
      clientName: client?.name,
      documentOriginalName: doc.original_name,
    });

    // When running with mock extractor, avoid accidental keyword triggers embedded in prompt instructions
    if (effectiveProvider === 'mock') {
      prompt = prompt
        .replace(/bill_of_supply|bill of supply/gi, 'exempt_supply')
        .replace(/credit_note|credit note/gi, 'adjustment_note');
    }

    const mimeType = doc.mime_type || (isPdf ? 'application/pdf' : 'image/jpeg');
    const fileName = doc.original_name || 'bill';

    try {
      const primaryRun = await runExtractorWithParseRetry(extractor, {
        buffer,
        mimeType,
        fileName,
        prompt,
        model: options?.model,
      });
      raw = primaryRun.raw;
      runProvider = primaryRun.provider;
      runModel = primaryRun.model;
      tokens = primaryRun.tokens;
      latencyMs = primaryRun.latencyMs;
    } catch (primaryErr) {
      const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      let providerResolved = false;

      if (effectiveProvider === 'gemini' && Boolean(process.env.ANTHROPIC_API_KEY)) {
        console.warn(
          `[pipeline] Gemini extraction failed for document ${doc.id}; falling back to anthropic: ${primaryMsg}`
        );
        const fallbackExtractor = getExtractionProvider('anthropic');
        try {
          const fallbackRun = await runExtractorWithParseRetry(fallbackExtractor, {
            buffer,
            mimeType,
            fileName,
            prompt,
          });
          raw = fallbackRun.raw;
          runProvider = fallbackRun.provider;
          runModel = fallbackRun.model;
          tokens = fallbackRun.tokens;
          latencyMs = fallbackRun.latencyMs;
          providerResolved = true;
        } catch (fallbackErr) {
          console.warn(`[pipeline] Anthropic fallback also failed: ${fallbackErr}`);
        }
      }

      if (!providerResolved) {
        // 1. Check DEMO_SAFE cached extraction
        if (isDemoSafeModeActive()) {
          const demoSafeResult = await getDemoSafeCachedResult(doc.sha256, fileName);
          if (demoSafeResult) {
            raw = demoSafeResult as unknown as ExtractedInvoiceRaw;
            outcome = 'cached';
            runProvider = 'demo-safe-cache';
            runModel = 'demo-safe-v1';
            providerResolved = true;
          }
        }

        // 2. Offline fallback on text layer if provider failed and no cache
        const shouldFallbackOffline =
          options?.offlineFallback === true ||
          isDemoSafeModeActive() ||
          process.env.ENABLE_OFFLINE_FALLBACK === 'true';

        if (!providerResolved && shouldFallbackOffline) {
          console.warn(
            `[pipeline] Providers unavailable / failed for document ${doc.id}; falling back to offline regex extractor.`
          );
          const textLayer = options?.rawText || extractRawTextFromBuffer(buffer, mimeType);
          const offlineResult = extractWithOfflineFallback(textLayer, {
            clientContext: client?.gstin ? { gstin: client.gstin } : undefined,
          });
          raw = offlineResult as unknown as ExtractedInvoiceRaw;
          runProvider = 'offline_regex';
          runModel = 'regex-v1';
          outcome = 'success';
          providerResolved = true;
        }

        if (!providerResolved) {
          if (primaryErr instanceof Error && primaryErr.name === 'ExtractionParseError') {
            throw primaryErr;
          }
          throw new Error(
            `Extraction failed with provider '${effectiveProvider}' for document ${doc.id}: ${primaryMsg}`
          );
        }
      }
    }
  }

  if (!raw) {
    throw new Error(`Extraction produced no valid payload for document ${doc.id}`);
  }

  // 5. Normalizers (numbers, dates, text)
  const rawSupplierName = raw.supplier_name?.value ? String(raw.supplier_name.value).trim() : 'Unknown Supplier';
  const rawSupplierGstin = raw.supplier_gstin?.value ? String(raw.supplier_gstin.value).trim().toUpperCase() : null;
  const supplierGstin = rawSupplierGstin;

  // Compute non-destructive GSTIN repair suggestion only (NEVER overwrite raw.supplier_gstin.value or supplierGstin)
  let suggestedSupplierGstin: string | null = null;
  if (supplierGstin && !validateGstin(supplierGstin).valid) {
    const repair = suggestGstinRepair(supplierGstin);
    if (repair.repaired && validateGstin(repair.repairedGstin).valid) {
      suggestedSupplierGstin = repair.repairedGstin;
    } else if (supplierGstin.length === 15) {
      try {
        const calculated =
          supplierGstin.slice(0, 14) + calculateGstinChecksum(supplierGstin.slice(0, 14));
        if (validateGstin(calculated).valid) {
          suggestedSupplierGstin = calculated;
        }
      } catch {
        // Ignore if checksum calculation fails
      }
    }
  }

  const rawInvoiceNo = raw.invoice_no?.value ? String(raw.invoice_no.value).trim() : '';
  const invoiceNo = rawInvoiceNo || 'UNKNOWN';
  const invoiceNoNorm = normalizeInvoiceNo(invoiceNo) || 'UNKNOWN';

  const rawDate = raw.invoice_date?.value ? String(raw.invoice_date.value).trim() : '';
  let invoiceDate = new Date().toISOString().slice(0, 10);
  let isDateMissing = false;
  let isDateUnreadable = false;
  if (!rawDate) {
    isDateMissing = true;
  } else {
    const dateRes = normalizeInvoiceDate(rawDate);
    if (dateRes.unreadable || !dateRes.normalized) {
      isDateUnreadable = true;
    } else {
      invoiceDate = dateRes.normalized;
    }
  }

  let placeOfSupply = raw.place_of_supply?.value ? String(raw.place_of_supply.value).trim().slice(0, 2) : '';
  if (!placeOfSupply || placeOfSupply.length !== 2) {
    placeOfSupply = client?.state_code || '99';
  }

  const taxableValue = parseIndianNumber(raw.taxable_value?.value ?? 0);
  const cgst = parseIndianNumber(raw.cgst?.value ?? 0);
  const sgst = parseIndianNumber(raw.sgst?.value ?? 0);
  const igst = parseIndianNumber(raw.igst?.value ?? 0);
  const cess = parseIndianNumber(raw.cess?.value ?? 0);
  const roundOff = parseIndianNumber(raw.round_off?.value ?? 0);
  const total = parseIndianNumber(raw.total?.value ?? 0);

  const [year, month] = invoiceDate.split('-');
  const periodFp = `${month || '01'}${year || '2026'}`;

  const normalizedLines: PersistLineItemPayload[] = (raw.line_items || []).map((item, idx) => ({
    line_number: idx + 1,
    description: item.item_description?.value ? String(item.item_description.value).trim() : `Item ${idx + 1}`,
    hsn_code: item.hsn_code?.value ? String(item.hsn_code.value).trim() : null,
    quantity: item.quantity?.value != null ? parseIndianNumber(item.quantity.value) : null,
    unit_price: item.unit_price?.value != null ? parseIndianNumber(item.unit_price.value) : null,
    taxable_value: parseIndianNumber(item.taxable_value?.value ?? 0),
    tax_rate: parseIndianNumber(item.gst_rate?.value ?? 0),
    cgst: parseIndianNumber(item.cgst_amount?.value ?? 0),
    sgst: parseIndianNumber(item.sgst_amount?.value ?? 0),
    igst: parseIndianNumber(item.igst_amount?.value ?? 0),
    cess: parseIndianNumber(item.cess_amount?.value ?? 0),
    total: parseIndianNumber(item.total_amount?.value ?? 0),
  }));

  // 6. Validators (arithmetic, gst-fields, consistency)
  const flags: ValidationFlag[] = validateInvoice(raw, raw.line_items, {
    currentDate: options?.currentDate,
    clientContext: {
      gstin: client?.gstin || undefined,
      constitution: client?.constitution || undefined,
    },
  });

  if (isDateMissing && !flags.some((f) => f.code === 'date_missing')) {
    flags.push({
      code: 'date_missing',
      severity: 'critical',
      field: 'invoice_date',
      message: 'Invoice issuance date is missing',
    });
  }
  if (isDateUnreadable && !flags.some((f) => f.code === 'date_unreadable')) {
    flags.push({
      code: 'date_unreadable',
      severity: 'critical',
      field: 'invoice_date',
      message: 'Invoice date could not be parsed into a calendar date',
      actual: rawDate,
    });
  }
  if (isMultipageTruncated && !flags.some((f) => f.code === 'multipage_truncated')) {
    flags.push({
      code: 'multipage_truncated',
      severity: 'warning',
      field: 'document',
      message: `PDF exceeded ${MAX_PDF_PAGES} pages; only first ${MAX_PDF_PAGES} pages were evaluated`,
    });
  }

  // 7. Duplicate Check against client's existing invoices
  let duplicateDocumentId: string | null = null;
  if (invoiceNoNorm && invoiceNoNorm !== 'UNKNOWN') {
    const { data: duplicates } = await supabase
      .from('invoices')
      .select('id, document_id')
      .eq('client_id', doc.client_id)
      .eq('invoice_no_norm', invoiceNoNorm)
      .is('deleted_at', null)
      .neq('document_id', doc.id)
      .limit(1);

    if (duplicates && duplicates.length > 0) {
      duplicateDocumentId = duplicates[0].document_id;
      flags.push({
        code: 'possible_duplicate',
        severity: 'critical',
        field: 'invoice_no',
        message: `Invoice number matches existing bill for this client`,
        actual: invoiceNoNorm,
      });
    }
  }

  // 8. Compute overall confidence
  const deduplicatedFlags = deduplicateFlags(flags);
  const overallConfidence = calculateOverallConfidence(raw, deduplicatedFlags);

  if (overallConfidence < ACCEPT_CONFIDENCE && !deduplicatedFlags.some((f) => f.code === 'low_confidence')) {
    deduplicatedFlags.push({
      code: 'low_confidence',
      severity: 'warning',
      field: 'overall_confidence',
      message: `Overall extraction confidence (${overallConfidence}) is below threshold (${ACCEPT_CONFIDENCE})`,
      actual: overallConfidence,
      expected: ACCEPT_CONFIDENCE,
    });
  }

  const enrichedFlags: ValidationFlagWithSuggestion[] = deduplicatedFlags.map((flag) => {
    if (flag.code === 'supplier_gstin_invalid' && suggestedSupplierGstin) {
      return {
        ...flag,
        expected: flag.expected ?? suggestedSupplierGstin,
        suggestion: suggestedSupplierGstin,
        message: flag.message.includes(suggestedSupplierGstin)
          ? flag.message
          : `${flag.message} (Suggested GSTIN: ${suggestedSupplierGstin})`,
      };
    }
    return flag;
  });

  // 9. Determine status
  const critical = hasCriticalFlags(enrichedFlags);
  const status: 'draft' | 'needs_review' =
    overallConfidence >= ACCEPT_CONFIDENCE && !critical ? 'draft' : 'needs_review';

  // 10. Extraction Fields mapping
  const fields: PersistFieldRecordPayload[] = [];
  addFieldPayload(fields, 'supplier_name', raw.supplier_name, runModel);
  addFieldPayload(fields, 'supplier_gstin', raw.supplier_gstin, runModel);
  addFieldPayload(fields, 'supplier_address', raw.supplier_address, runModel);
  addFieldPayload(fields, 'buyer_name', raw.buyer_name, runModel);
  addFieldPayload(fields, 'buyer_gstin', raw.buyer_gstin, runModel);
  addFieldPayload(fields, 'invoice_no', raw.invoice_no, runModel);
  addFieldPayload(fields, 'invoice_date', raw.invoice_date, runModel);
  addFieldPayload(fields, 'place_of_supply', raw.place_of_supply, runModel);
  addFieldPayload(fields, 'taxable_value', raw.taxable_value, runModel);
  addFieldPayload(fields, 'cgst', raw.cgst, runModel);
  addFieldPayload(fields, 'sgst', raw.sgst, runModel);
  addFieldPayload(fields, 'igst', raw.igst, runModel);
  addFieldPayload(fields, 'cess', raw.cess, runModel);
  addFieldPayload(fields, 'round_off', raw.round_off, runModel);
  addFieldPayload(fields, 'total', raw.total, runModel);

  (raw.line_items || []).forEach((item, idx) => {
    addFieldPayload(fields, `lines[${idx}].description`, item.item_description, runModel);
    addFieldPayload(fields, `lines[${idx}].hsn`, item.hsn_code, runModel);
    addFieldPayload(fields, `lines[${idx}].quantity`, item.quantity, runModel);
    addFieldPayload(fields, `lines[${idx}].unit_price`, item.unit_price, runModel);
    addFieldPayload(fields, `lines[${idx}].taxable_value`, item.taxable_value, runModel);
    addFieldPayload(fields, `lines[${idx}].gst_rate`, item.gst_rate, runModel);
    addFieldPayload(fields, `lines[${idx}].total`, item.total_amount, runModel);
  });

  const persistPayload: PipelinePersistPayload = {
    document_id: doc.id,
    firm_id: doc.firm_id,
    client_id: doc.client_id,
    supplier: {
      name: rawSupplierName,
      gstin: supplierGstin,
    },
    invoice: {
      invoice_no: invoiceNo,
      invoice_no_norm: invoiceNoNorm,
      invoice_date: invoiceDate,
      place_of_supply: placeOfSupply,
      taxable_value: taxableValue,
      cgst,
      sgst,
      igst,
      cess,
      round_off: roundOff,
      total,
      is_credit_note: raw.is_credit_note?.value === true,
      period_fp: periodFp,
      status,
      flags: enrichedFlags,
    },
    lines: normalizedLines,
    fields,
    overall_confidence: overallConfidence,
    flags: enrichedFlags,
    duplicate_document_id: duplicateDocumentId,
    ...(runProvider === 'offline_regex'
      ? {
          method: 'offline_regex',
          offline_fallback: true,
          low_confidence: true,
          needs_review: true,
        }
      : {}),
    ...(suggestedSupplierGstin
      ? { suggestions: { supplier_gstin: suggestedSupplierGstin } }
      : {}),
  };

  const costInr = estimateCostInr(tokens, runProvider);

  // 11. Persist atomically via RPC complete_extraction
  const { error: rpcError } = await supabase.rpc('complete_extraction', {
    p_document_id: doc.id,
    p_payload: {
      ...persistPayload,
      run: {
        provider: runProvider,
        model: runModel,
        tokens: (tokens?.prompt ?? 0) + (tokens?.completion ?? 0),
        latency_ms: latencyMs,
        cost_estimate_inr: costInr,
        outcome,
      },
    },
  });

  if (rpcError) {
    throw new Error(`complete_extraction RPC failed for document ${doc.id}: ${rpcError.message}`);
  }

  // 12. Write to extraction_cache on success (cache miss only)
  if (outcome !== 'cached' && doc.sha256) {
    const { error: cacheError } = await supabase.from('extraction_cache').upsert(
      {
        sha256: doc.sha256,
        provider: runProvider,
        model: runModel,
        payload: raw,
      },
      { onConflict: 'sha256' }
    );

    if (cacheError) {
      console.error(`[pipeline] Failed to update extraction_cache for ${doc.sha256}:`, cacheError.message);
    }
  }

  console.log(
    `[pipeline] Processed document ${doc.id}: invoice_no=${invoiceNo}, supplier=${maskGstin(supplierGstin)}, status=${status}, confidence=${overallConfidence}, outcome=${outcome}`
  );

  return persistPayload;
}
