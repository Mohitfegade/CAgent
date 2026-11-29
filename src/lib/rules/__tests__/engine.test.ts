import { describe, it, expect, beforeEach } from 'vitest';
import { getRule, getRateForItem, getAmountTolerance } from '../engine';
import { clearRulesCache } from '../lookup';
import { createRulesTestSupabaseClient } from '../test-loader';
import type { SupabaseClientLike } from '../types';
import {
  PLAUSIBLE_GST_RATES,
  MONEY_TOLERANCE_LINE,
} from '@/lib/extraction/thresholds';

describe('Statutory Rules Engine: getRule', () => {
  beforeEach(() => {
    clearRulesCache();
  });

  it('retrieves ims_deemed_acceptance_day = 14 with statutory citation', async () => {
    const result = await getRule<number>('ims_deemed_acceptance_day', '2026-11-01');
    expect(result.key).toBe('ims_deemed_acceptance_day');
    expect(result.value).toBe(14);
    expect(result.citation).toContain('CGST Rule 60(7)');
    expect(result.source_ref).toContain('RULE-10');
    expect(result.verified_by_ca).toBe(false);
  });

  it('retrieves pending_cap_periods = 1 for monthly filers', async () => {
    const result = await getRule<number>('pending_cap_periods', '2026-10-15');
    expect(result.value).toBe(1);
    expect(result.source_ref).toContain('RULE-11');
    expect(result.verified_by_ca).toBe(false);
  });

  it('retrieves pending_cap_periods_qrmp = 1 for QRMP filers', async () => {
    const result = await getRule<number>('pending_cap_periods_qrmp', '2026-10-15');
    expect(result.value).toBe(1);
    expect(result.source_ref).toContain('RULE-11');
  });

  it('retrieves amount_tolerance = 1.00', async () => {
    const result = await getRule<number>('amount_tolerance', '2026-10-15');
    expect(result.value).toBe(1.0);
    expect(result.citation).toContain('Section 170 CGST Act');
  });

  it('retrieves rule_37_days = 180', async () => {
    const result = await getRule<number>('rule_37_days', '2026-10-15');
    expect(result.value).toBe(180);
    expect(result.citation).toContain('Rule 37 CGST Rules');
  });

  it('retrieves section_43bh_days = 15/45', async () => {
    const result = await getRule<{ without_agreement: number; with_agreement: number }>(
      'section_43bh_days',
      '2026-10-15'
    );
    expect(result.value.without_agreement).toBe(15);
    expect(result.value.with_agreement).toBe(45);
    expect(result.citation).toContain('Section 43B(h)');
  });

  it('retrieves plausible_rate_list = [0, 0.25, 3, 5, 12, 18, 28, 40]', async () => {
    const result = await getRule<number[]>('plausible_rate_list', '2026-10-15');
    expect(result.value).toEqual([0, 0.25, 3, 5, 12, 18, 28, 40]);
    expect(PLAUSIBLE_GST_RATES).toEqual(result.value);
  });

  it('retrieves canonical amount_tolerance via getAmountTolerance and aligns with MONEY_TOLERANCE_LINE', async () => {
    const tol = await getAmountTolerance('2026-10-15');
    expect(tol).toBe(1.0);
    expect(MONEY_TOLERANCE_LINE).toBe(tol);
  });

  it('loads rule_params and gst_rate_rules from Supabase test client backed by rules/*.json', async () => {
    const supabase = createRulesTestSupabaseClient();

    const tolRule = await getRule<number>('amount_tolerance', '2026-10-15', { supabase });
    expect(tolRule.value).toBe(1.0);
    expect(tolRule.rule_id).toBeTruthy();
    expect(tolRule.citation).toContain('Section 170 CGST Act');

    const ratesRule = await getRule<number[]>('plausible_rate_list', '2026-10-15', { supabase });
    expect(ratesRule.value).toEqual([0, 0.25, 3, 5, 12, 18, 28, 40]);

    const tolValue = await getAmountTolerance('2026-10-15', { supabase });
    expect(tolValue).toBe(1.0);

    const rateResult = await getRateForItem('Classmate Notebook', '4820', '2026-10-01', {
      supabase,
    });
    expect(rateResult.rate).toBe(0.0);
    expect(rateResult.rule_id).toBeTruthy();
  });

  it('throws plain Error when a rule key is missing from rule_params in Supabase', async () => {
    const supabase = createRulesTestSupabaseClient({
      excludeKeys: ['amount_tolerance'],
    });

    await expect(
      getRule('amount_tolerance', '2026-10-15', { supabase })
    ).rejects.toThrow(/Statutory rule parameter 'amount_tolerance' not found in rules registry/);
  });

  it('throws plain Error when an invalid Supabase client is passed', async () => {
    const brokenClient = {} as SupabaseClientLike;
    await expect(
      getRule('amount_tolerance', '2026-10-15', { supabase: brokenClient })
    ).rejects.toThrow(/Invalid Supabase client/);
  });

  it('throws for unknown rule parameter', async () => {
    await expect(getRule('unknown_nonexistent_key', '2026-10-15')).rejects.toThrow(
      /not found in rules registry/
    );
  });
});

describe('Statutory Rules Engine: getRateForItem & Date Boundaries', () => {
  beforeEach(() => {
    clearRulesCache();
  });

  it('rates HSN 4901 printed books at 0% (Nil) unconditionally', async () => {
    const res = await getRateForItem('Oxford English Dictionary', '4901', '2026-05-10');
    expect(res.rate).toBe(0.0);
    expect(res.citation).toContain('Entry 119');
    expect(res.source_ref).toContain('RULE-04');
    expect(res.verified_by_ca).toBe(false);
  });

  it('rates HSN 4820 exercise books at 12% BEFORE the 2025-09-22 boundary', async () => {
    const res = await getRateForItem('Navneet 100 Page Exercise Book', '4820', '2025-08-15');
    expect(res.rate).toBe(12.0);
    expect(res.citation).toContain('12%');
    expect(res.effective_to).toBe('2025-09-21');
  });

  it('rates HSN 4820 exercise books at 0% (Nil) ON and AFTER 2025-09-22 boundary', async () => {
    // Exact boundary date
    const resExact = await getRateForItem('Navneet 100 Page Exercise Book', '4820', '2025-09-22');
    expect(resExact.rate).toBe(0.0);
    expect(resExact.citation).toContain('Nil');

    // Future date
    const resFuture = await getRateForItem('Classmate Ruled Notebook 192 pgs', '48202000', '2026-10-01');
    expect(resFuture.rate).toBe(0.0);
    expect(resFuture.citation).toContain('Nil');
  });

  it('rates HSN 4820 commercial registers at 18% regardless of date', async () => {
    const res = await getRateForItem('Hardcover Account Sales Register 400 pgs', '48201000', '2026-10-01');
    expect(res.rate).toBe(18.0);
    expect(res.citation).toContain('Registers and diaries: 18%');
  });

  it('rates HSN 9608 pens at 18%', async () => {
    const res = await getRateForItem('Reynolds 045 Ball Point Pen Pack', '9608', '2026-10-01');
    expect(res.rate).toBe(18.0);
    expect(res.citation).toContain('HSN 9608 Pens: 18%');
  });

  it('rates HSN 9609 pencils at 12%', async () => {
    const res = await getRateForItem('Apsara Platinum Extra Dark Pencils Box', '9609', '2026-10-01');
    expect(res.rate).toBe(12.0);
    expect(res.citation).toContain('HSN 9609 Pencils: 12%');
  });

  it('resolves rate by description matching when HSN is missing or null', async () => {
    const resPen = await getRateForItem('Cello Gripper Ball Pen Blue', null, '2026-10-01');
    expect(resPen.rate).toBe(18.0);

    const resNotebook = await getRateForItem('Student Notebook 120 Pages', '', '2026-10-01');
    expect(resNotebook.rate).toBe(0.0);
  });

  it('falls back to 18% standard rate when item is unclassified', async () => {
    const res = await getRateForItem('Generic Plastic Industrial Valve', '8481', '2026-10-01');
    expect(res.rate).toBe(18.0);
    expect(res.rule_key).toBe('standard_goods_fallback');
  });
});
