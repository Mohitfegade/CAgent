import { describe, expect, it } from 'vitest';
import { getGstr3bRulesConfig } from '../rules';
import {
  Gstr3bPortalImportError,
  PORTAL_ADAPTER_MAPPING,
  parsePortalGstr3bJson,
  safeParsePortalGstr3bJson,
} from '../portalImport';

function buildValidPortalJson() {
  return {
    gstin: '27AABCU9603R1ZM',
    ret_period: '112026',
    sup_details: {
      osup_det: {
        txval: 100000.5,
        iamt: 9000.09,
        camt: 4500,
        samt: 4500,
        csamt: 0,
      },
      osup_zero: {
        txval: 25000,
        iamt: 0,
        csamt: 0,
      },
      osup_nil_exmp: {
        txval: 12000,
      },
      isup_rev: {
        txval: 10000,
        iamt: 0,
        camt: 900,
        samt: 900,
        csamt: 0,
      },
      osup_nongst: {
        txval: 500,
      },
    },
    inter_sup: {
      unreg_details: [
        { pos: '29', txval: 40000.25, iamt: 7200.05 },
        { pos: '07', txval: 10000, iamt: 1800 },
      ],
      comp_details: [{ pos: '29', txval: 5000, iamt: 900 }],
      uin_details: [{ pos: '29', txval: 2000, iamt: 360 }],
    },
    itc_elg: {
      itc_avl: [
        { ty: 'IMPG', iamt: 1500, csamt: 0 },
        { ty: 'IMPS', iamt: 600, csamt: 0 },
        { ty: 'ISRC', iamt: 0, camt: 900, samt: 900, csamt: 0 },
        { ty: 'ISD', iamt: 300, camt: 150, samt: 150, csamt: 0 },
        { ty: 'OTH', iamt: 5000.12, camt: 2000.34, samt: 2000.34, csamt: 100 },
      ],
      itc_rev: [
        { ty: 'RUL', iamt: 200, camt: 100, samt: 100, csamt: 0 },
        { ty: 'OTH', iamt: 0, camt: 50, samt: 50, csamt: 0 },
      ],
      itc_net: {
        iamt: 7200.12,
        camt: 2900.34,
        samt: 2900.34,
        csamt: 100,
      },
      itc_inelg: [
        { ty: 'RUL', iamt: 400, camt: 200, samt: 200, csamt: 0 },
        { ty: 'OTH', iamt: 100, camt: 0, samt: 0, csamt: 0 },
      ],
    },
  };
}

describe('parsePortalGstr3bJson (Lane E)', () => {
  it('documents unconfirmed portal mapping constant cleanly', () => {
    expect(PORTAL_ADAPTER_MAPPING.schemaStatus).toBe('unconfirmed');
    expect(PORTAL_ADAPTER_MAPPING.verificationNote).toMatch(/real downloaded/i);
  });

  it('parses valid GSTN auto-populated GSTR-3B JSON into exact integer paise', () => {
    const expectedVersion =
      getGstr3bRulesConfig().rules.portal_import_adapter.adapter_version;
    const raw = JSON.stringify(buildValidPortalJson());

    const parsed = parsePortalGstr3bJson(raw);

    expect(parsed.adapterVersion).toBe(expectedVersion);
    expect(parsed.gstin).toBe('27AABCU9603R1ZM');
    expect(parsed.retPeriod).toBe('112026');

    // Table 3.1 exact integer paise (zero float drift)
    expect(parsed.table31.outwardTaxable31a).toEqual({
      taxableValuePaise: 10000050,
      igstPaise: 900009,
      cgstPaise: 450000,
      sgstPaise: 450000,
      cessPaise: 0,
    });
    expect(parsed.table31.zeroRated31b.taxableValuePaise).toBe(2500000);
    expect(parsed.table31.nilExempt31c.taxableValuePaise).toBe(1200000);
    expect(parsed.table31.inwardRcm31d).toEqual({
      taxableValuePaise: 1000000,
      igstPaise: 0,
      cgstPaise: 90000,
      sgstPaise: 90000,
      cessPaise: 0,
    });
    expect(parsed.table31.nonGst31e.taxableValuePaise).toBe(50000);

    // Table 3.2 merged by POS and sorted
    expect(parsed.table32).toEqual([
      {
        placeOfSupply: '07',
        placeOfSupplyName: 'Delhi',
        unregisteredTaxablePaise: 1000000,
        unregisteredIgstPaise: 180000,
        compositionTaxablePaise: 0,
        compositionIgstPaise: 0,
        uinTaxablePaise: 0,
        uinIgstPaise: 0,
      },
      {
        placeOfSupply: '29',
        placeOfSupplyName: 'Karnataka',
        unregisteredTaxablePaise: 4000025,
        unregisteredIgstPaise: 720005,
        compositionTaxablePaise: 500000,
        compositionIgstPaise: 90000,
        uinTaxablePaise: 200000,
        uinIgstPaise: 36000,
      },
    ]);

    // Table 4 exact integer paise
    expect(parsed.table4.itc4A1ImportGoods).toEqual({
      igstPaise: 150000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 0,
    });
    expect(parsed.table4.itc4A2ImportServices.igstPaise).toBe(60000);
    expect(parsed.table4.itc4A3InwardRcm.cgstPaise).toBe(90000);
    expect(parsed.table4.itc4A4Isd.igstPaise).toBe(30000);
    expect(parsed.table4.itc4A5AllOther).toEqual({
      igstPaise: 500012,
      cgstPaise: 200034,
      sgstPaise: 200034,
      cessPaise: 10000,
    });
    expect(parsed.table4.itc4B1Rule38_42_43.igstPaise).toBe(20000);
    expect(parsed.table4.itc4B2Others.cgstPaise).toBe(5000);
    expect(parsed.table4.itc4CNet).toEqual({
      igstPaise: 720012,
      cgstPaise: 290034,
      sgstPaise: 290034,
      cessPaise: 10000,
    });
    expect(parsed.table4.itc4D1Sec17_5.igstPaise).toBe(40000);
    expect(parsed.table4.itc4D2Others.igstPaise).toBe(10000);
  });

  it('handles omitted optional inter_sup and optional intr_ltfee cleanly', () => {
    const payload = buildValidPortalJson();
    delete (payload as { inter_sup?: unknown }).inter_sup;

    const parsed = parsePortalGstr3bJson(payload);
    expect(parsed.table32).toEqual([]);
    expect(parsed.portalInterestPaise).toBeUndefined();
    expect(parsed.portalLateFeePaise).toBeUndefined();
  });

  it('parses optional intr_ltfee when present', () => {
    const payload = {
      ...buildValidPortalJson(),
      intr_ltfee: {
        intr_details: { iamt: 0, camt: 125.5, samt: 125.5, csamt: 0 },
        ltfee_details: { iamt: 0, camt: 25, samt: 25, csamt: 0 },
      },
    };

    const parsed = parsePortalGstr3bJson(payload);
    expect(parsed.portalInterestPaise).toEqual({
      igstPaise: 0,
      cgstPaise: 12550,
      sgstPaise: 12550,
      cessPaise: 0,
    });
    expect(parsed.portalLateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 2500,
      sgstPaise: 2500,
      cessPaise: 0,
    });
  });

  it('avoids floating-point precision drift (e.g. 19.99 rupees -> 1999 paise)', () => {
    const payload = buildValidPortalJson();
    payload.sup_details.osup_det.txval = 19.99;
    payload.sup_details.osup_det.iamt = 1.13;

    const parsed = parsePortalGstr3bJson(payload);
    expect(parsed.table31.outwardTaxable31a.taxableValuePaise).toBe(1999);
    expect(parsed.table31.outwardTaxable31a.igstPaise).toBe(113);
  });

  describe('strict fail-closed validation (never guesses or silently returns zeros)', () => {
    it('throws Gstr3bPortalImportError on empty or invalid JSON string', () => {
      expect(() => parsePortalGstr3bJson('')).toThrowError(
        Gstr3bPortalImportError
      );
      expect(() => parsePortalGstr3bJson('{not-json')).toThrowError(
        Gstr3bPortalImportError
      );
    });

    it('fails with missingKeys when required top-level keys are absent (e.g. different format)', () => {
      const gstr2bLikeFile = {
        gstin: '27AABCU9603R1ZM',
        fp: '112026',
        docdata: { b2b: [] },
      };

      const res = safeParsePortalGstr3bJson(gstr2bLikeFile);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toBeInstanceOf(Gstr3bPortalImportError);
        expect(res.error.code).toBe('MISSING_REQUIRED_KEYS');
        expect(res.missingKeys).toEqual(['ret_period', 'sup_details', 'itc_elg']);
      }
    });

    it('fails closed when sup_details is missing required sub-structures like isup_rev', () => {
      const payload = buildValidPortalJson();
      delete (payload.sup_details as { isup_rev?: unknown }).isup_rev;

      try {
        parsePortalGstr3bJson(payload);
        expect.fail('Expected Gstr3bPortalImportError');
      } catch (err) {
        expect(err).toBeInstanceOf(Gstr3bPortalImportError);
        const e = err as Gstr3bPortalImportError;
        expect(e.code).toBe('MISSING_REQUIRED_KEYS');
        expect(e.missingKeys).toContain('sup_details.isup_rev');
      }
    });

    it('fails closed when sup_details uses renamed/unexpected keys', () => {
      const payload = buildValidPortalJson();
      const brokenSup = {
        ...payload.sup_details,
        outward_taxable: payload.sup_details.osup_det,
      };
      delete (brokenSup as { osup_det?: unknown }).osup_det;

      expect(() =>
        parsePortalGstr3bJson({ ...payload, sup_details: brokenSup })
      ).toThrowError(Gstr3bPortalImportError);
    });

    it('fails closed when tax fields inside osup_det use wrong key names (e.g. igst instead of iamt)', () => {
      const payload = buildValidPortalJson();
      (payload.sup_details as Record<string, unknown>).osup_det = {
        txval: 1000,
        igst: 180,
      };

      expect(() => parsePortalGstr3bJson(payload)).toThrowError(
        Gstr3bPortalImportError
      );
    });

    it('fails closed when itc_elg.itc_avl is an object instead of an array', () => {
      const payload = buildValidPortalJson();
      (payload.itc_elg as Record<string, unknown>).itc_avl = {
        OTH: { iamt: 500, camt: 0, samt: 0, csamt: 0 },
      };

      expect(() => parsePortalGstr3bJson(payload)).toThrowError(
        Gstr3bPortalImportError
      );
    });

    it('fails closed when itc_elg.itc_avl contains an unrecognized ty code', () => {
      const payload = buildValidPortalJson();
      payload.itc_elg.itc_avl.push({
        ty: 'UNKNOWN_TY',
        iamt: 100,
        camt: 0,
        samt: 0,
        csamt: 0,
      });

      expect(() => parsePortalGstr3bJson(payload)).toThrowError(
        Gstr3bPortalImportError
      );
    });

    it('fails closed when monetary values are non-numeric, null, or boolean', () => {
      const payload = buildValidPortalJson();
      (payload.sup_details.osup_det as Record<string, unknown>).txval = null;
      expect(() => parsePortalGstr3bJson(payload)).toThrowError(
        Gstr3bPortalImportError
      );

      const payload2 = buildValidPortalJson();
      (payload2.sup_details.osup_det as Record<string, unknown>).iamt = 'abc';
      expect(() => parsePortalGstr3bJson(payload2)).toThrowError(
        Gstr3bPortalImportError
      );
    });

    it('fails closed on invalid gstin, ret_period, or unrecognized Table 3.2 state code', () => {
      const badPeriod = buildValidPortalJson();
      badPeriod.ret_period = '2026-11';
      expect(() => parsePortalGstr3bJson(badPeriod)).toThrowError(
        Gstr3bPortalImportError
      );

      const badPos = buildValidPortalJson();
      badPos.inter_sup.unreg_details[0].pos = '00';
      expect(() => parsePortalGstr3bJson(badPos)).toThrowError(
        Gstr3bPortalImportError
      );
    });

    it('respects custom required_top_level_keys passed via config', () => {
      const payload = buildValidPortalJson();
      expect(() =>
        parsePortalGstr3bJson(payload, {
          adapter_version: '2025.1-custom',
          required_top_level_keys: ['gstin', 'ret_period', 'sup_details', 'itc_elg', 'inter_sup'],
        })
      ).not.toThrow();

      delete (payload as { inter_sup?: unknown }).inter_sup;
      const res = safeParsePortalGstr3bJson(payload, {
        adapter_version: '2025.1-custom',
        required_top_level_keys: ['gstin', 'ret_period', 'sup_details', 'itc_elg', 'inter_sup'],
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.missingKeys).toEqual(['inter_sup']);
        expect(res.error.adapterVersion).toBe('2025.1-custom');
      }
    });
  });
});
