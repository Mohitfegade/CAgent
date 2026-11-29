import { describe, it, expect, beforeEach } from 'vitest';
import {
  calculatePendingDeadline,
  classifyMatchResult,
  classifyReconciliationResults,
} from '@/lib/recon/classifier';
import type { MatchResult, DiffBreakdown } from '@/lib/recon/matcher';
import { clearRulesCache } from '../lookup';
import { createRulesTestSupabaseClient, loadRulesFromDisk } from '../test-loader';

const ZERO_DIFFS: DiffBreakdown = {
  taxable_diff: 0,
  cgst_diff: 0,
  sgst_diff: 0,
  igst_diff: 0,
  cess_diff: 0,
  total_tax_diff: 0,
  total_diff: 0,
};

describe('IMS Classifier with Real Rules Registry (no engine mock)', () => {
  beforeEach(() => {
    clearRulesCache();
  });

  it('calculates pending deadlines using real pending_cap_periods and pending_cap_periods_qrmp from Supabase', async () => {
    const supabase = createRulesTestSupabaseClient();
    const onDate = new Date('2026-10-15T00:00:00Z');

    const monthly = await calculatePendingDeadline('042026', false, onDate, { supabase });
    expect(monthly).toBe('2026-05-31');

    const qrmp = await calculatePendingDeadline('042026', true, onDate, { supabase });
    expect(qrmp).toBe('2026-07-31');

    const rollover = await calculatePendingDeadline('122026', false, onDate, { supabase });
    expect(rollover).toBe('2027-01-31');
  });

  it('classifies reconciliation results using real rule keys, rule_id, and statutory citations', async () => {
    const supabase = createRulesTestSupabaseClient();
    const onDate = new Date('2026-10-15T00:00:00Z');

    const invBase = {
      id: 'inv-1',
      invoice_no: 'INV-2026-001',
      invoice_no_norm: 'INV2026001',
      supplier_id: 'sup-1',
      supplier_gstin: '27AAPFU0939F1ZV',
      invoice_date: '2026-04-10',
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      igst: 0,
      cess: 0,
      total: 1180,
    };

    const matches: MatchResult[] = [
      {
        invoice_id: 'inv-1',
        gstr2b_record_id: 'rec-1',
        status: 'matched',
        match_pass: 1,
        diff_taxable: 0,
        diff_tax: 0,
        diffs: ZERO_DIFFS,
        invoice: invBase,
      },
      {
        invoice_id: 'inv-2',
        gstr2b_record_id: 'rec-2',
        status: 'period_shift',
        match_pass: 3,
        diff_taxable: 0,
        diff_tax: 0,
        diffs: ZERO_DIFFS,
      },
      {
        invoice_id: 'inv-3',
        gstr2b_record_id: 'rec-3',
        status: 'mismatch',
        match_pass: 2,
        diff_taxable: 500,
        diff_tax: 90,
        diffs: { ...ZERO_DIFFS, taxable_diff: 500, total_tax_diff: 90, total_diff: 590 },
      },
      {
        invoice_id: null,
        gstr2b_record_id: 'rec-4',
        status: 'missing_in_books',
        match_pass: null,
        diff_taxable: -1000,
        diff_tax: -180,
        diffs: { ...ZERO_DIFFS, taxable_diff: -1000, total_tax_diff: -180, total_diff: -1180 },
      },
      {
        invoice_id: 'inv-cn',
        gstr2b_record_id: 'rec-cn',
        status: 'matched',
        match_pass: 1,
        diff_taxable: 0,
        diff_tax: 0,
        diffs: ZERO_DIFFS,
        record: {
          id: 'rec-cn',
          doc_no: 'CN-2026-001',
          supplier_gstin: '27AAPFU0939F1ZV',
          doc_date: '2026-04-12',
          taxable_value: 500,
          cgst: 45,
          sgst: 45,
          igst: 0,
          cess: 0,
          total: 590,
          is_credit_note: true,
          section: 'CDNR',
          return_period_fp: '042026',
        },
      },
      // Duplicate invoice number in books (same supplier + invoice_no_norm as inv-1, not matched)
      {
        invoice_id: 'inv-1-dup',
        gstr2b_record_id: null,
        status: 'missing_in_2b',
        match_pass: null,
        diff_taxable: 1000,
        diff_tax: 180,
        diffs: { ...ZERO_DIFFS, taxable_diff: 1000, total_tax_diff: 180, total_diff: 1180 },
        invoice: { ...invBase, id: 'inv-1-dup' },
      },
      {
        invoice_id: 'inv-unreported',
        gstr2b_record_id: null,
        status: 'missing_in_2b',
        match_pass: null,
        diff_taxable: 2000,
        diff_tax: 360,
        diffs: { ...ZERO_DIFFS, taxable_diff: 2000, total_tax_diff: 360, total_diff: 2360 },
      },
    ];

    const results = await classifyReconciliationResults(matches, {
      isQrmp: false,
      onDate,
      supabase,
    });

    expect(results).toHaveLength(7);

    // 1. matched -> uses amount_tolerance
    expect(results[0].suggestion).toBe('accept');
    expect(results[0].rule_id).toContain('amount_tolerance');
    expect(results[0].citation).toContain('Section 170 CGST Act');
    expect(results[0].deadline).toBeNull();

    // 2. period_shift -> uses ims_deemed_acceptance_day
    expect(results[1].suggestion).toBe('accept');
    expect(results[1].rule_id).toContain('ims_deemed_acceptance_day');
    expect(results[1].citation).toContain('CGST Rule 60(7)');

    // 3. mismatch -> uses amount_tolerance
    expect(results[2].suggestion).toBe('pending');
    expect(results[2].rule_id).toContain('amount_tolerance');
    expect(results[2].citation).toContain('Circular 64/38/2018-GST');
    expect(results[2].reason).toContain('₹500.00 taxable');

    // 4. missing_in_books -> uses ims_deemed_acceptance_day
    expect(results[3].suggestion).toBe('pending');
    expect(results[3].rule_id).toContain('ims_deemed_acceptance_day');
    expect(results[3].citation).toContain('CGST Rule 60(7)');
    expect(results[3].reason).toContain('14th');

    // 5. credit note -> uses pending_cap_periods
    expect(results[4].suggestion).toBe('pending');
    expect(results[4].rule_id).toContain('pending_cap_periods');
    expect(results[4].citation).toContain('FAQ No. 18');
    expect(results[4].deadline).toBe('2026-05-31');

    // 6. duplicate_in_books -> uses rule_37_days + Section 50
    expect(results[5].suggestion).toBe('reject');
    expect(results[5].rule_id).toContain('rule_37_days');
    expect(results[5].citation).toContain('Rule 37 CGST Rules');
    expect(results[5].citation).toContain('Section 50');
    expect(results[5].citation).not.toContain('%');

    // 7. missing_in_2b -> none
    expect(results[6].suggestion).toBe('none');
    expect(results[6].rule_id).toBeNull();
    expect(results[6].citation).toContain('Section 16(2)(aa)');
  });

  it('uses pending_cap_periods_qrmp for QRMP credit notes', async () => {
    const supabase = createRulesTestSupabaseClient();
    const onDate = new Date('2026-10-15T00:00:00Z');

    const cnMatch: MatchResult = {
      invoice_id: 'inv-cn',
      gstr2b_record_id: 'rec-cn',
      status: 'matched',
      match_pass: 1,
      diff_taxable: 0,
      diff_tax: 0,
      diffs: ZERO_DIFFS,
      record: {
        id: 'rec-cn',
        doc_no: 'CN-2026-002',
        supplier_gstin: '27AAPFU0939F1ZV',
        doc_date: '2026-04-12',
        taxable_value: 500,
        cgst: 45,
        sgst: 45,
        igst: 0,
        cess: 0,
        total: 590,
        is_credit_note: true,
        section: 'CDNR',
        return_period_fp: '042026',
      },
    };

    const result = await classifyMatchResult(cnMatch, {
      isQrmp: true,
      onDate,
      supabase,
    });

    expect(result.suggestion).toBe('pending');
    expect(result.rule_id).toContain('pending_cap_periods_qrmp');
    expect(result.citation).toContain('FAQ No. 19');
    expect(result.deadline).toBe('2026-07-31');
  });

  it('throws plain Error when required rule keys are missing from rule_params', async () => {
    const onDate = new Date('2026-10-15T00:00:00Z');

    const missingCapMonthly = createRulesTestSupabaseClient({
      excludeKeys: ['pending_cap_periods'],
    });
    await expect(
      calculatePendingDeadline('042026', false, onDate, { supabase: missingCapMonthly })
    ).rejects.toThrow(/Statutory rule parameter 'pending_cap_periods' not found in rules registry/);

    const missingCapQrmp = createRulesTestSupabaseClient({
      excludeKeys: ['pending_cap_periods_qrmp'],
    });
    await expect(
      calculatePendingDeadline('042026', true, onDate, { supabase: missingCapQrmp })
    ).rejects.toThrow(
      /Statutory rule parameter 'pending_cap_periods_qrmp' not found in rules registry/
    );

    const missingTolerance = createRulesTestSupabaseClient({
      excludeKeys: ['amount_tolerance'],
    });
    await expect(
      classifyMatchResult(
        {
          invoice_id: 'inv-1',
          gstr2b_record_id: 'rec-1',
          status: 'matched',
          match_pass: 1,
          diff_taxable: 0,
          diff_tax: 0,
          diffs: ZERO_DIFFS,
        },
        { onDate, supabase: missingTolerance }
      )
    ).rejects.toThrow(/Statutory rule parameter 'amount_tolerance' not found in rules registry/);

    const missingDeemedDay = createRulesTestSupabaseClient({
      excludeKeys: ['ims_deemed_acceptance_day'],
    });
    await expect(
      classifyMatchResult(
        {
          invoice_id: null,
          gstr2b_record_id: 'rec-1',
          status: 'missing_in_books',
          match_pass: null,
          diff_taxable: -100,
          diff_tax: -18,
          diffs: ZERO_DIFFS,
        },
        { onDate, supabase: missingDeemedDay }
      )
    ).rejects.toThrow(
      /Statutory rule parameter 'ims_deemed_acceptance_day' not found in rules registry/
    );

    const missingRule37 = createRulesTestSupabaseClient({
      excludeKeys: ['rule_37_days'],
    });
    await expect(
      classifyMatchResult(
        {
          invoice_id: 'inv-dup',
          gstr2b_record_id: null,
          status: 'missing_in_2b',
          match_pass: null,
          diff_taxable: 100,
          diff_tax: 18,
          diffs: ZERO_DIFFS,
        },
        { onDate, isDuplicateInBooks: true, supabase: missingRule37 }
      )
    ).rejects.toThrow(/Statutory rule parameter 'rule_37_days' not found in rules registry/);
  });

  it('throws plain Error when rule_params contains an invalid non-numeric value instead of defaulting', async () => {
    const loaded = loadRulesFromDisk();
    const corruptedParams = loaded.ruleParams.map((row) =>
      row.key === 'pending_cap_periods' ? { ...row, value: {} } : row
    );
    const supabase = createRulesTestSupabaseClient({ ruleParams: corruptedParams });

    await expect(
      calculatePendingDeadline('042026', false, new Date('2026-10-15T00:00:00Z'), {
        supabase,
      })
    ).rejects.toThrow(/Invalid statutory rule value for 'pending_cap_periods'/);
  });
});
