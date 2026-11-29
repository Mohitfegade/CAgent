# Offline Robustness & Demo Safe-Mode Review (R2)

**Review Date:** 2026-11-17  
**Reviewer:** Automated Resilience & Offline Architecture Reviewer  
**Scope:** `src/lib/env.ts`, `src/server/extraction/demo-safe.ts`, `src/server/extraction/offline-fallback.ts`, `src/server/extraction/pipeline.ts`, `scripts/demo-reset.mjs`

---

## 1. DEMO_SAFE Mode Guardrails

### Production Refusal
Under `AGENT_HEADER.md` Section 2.1, fake data or mock bypasses must never activate in production environments.
- Enforced in `src/lib/env.ts`:
  ```ts
  if (process.env.NODE_ENV === 'production' && process.env.DEMO_SAFE === 'true') {
    if (process.env.ALLOW_DEMO_IN_PRODUCTION !== 'true') {
      throw new Error(
        'DEMO_SAFE mode is strictly prohibited in production unless ALLOW_DEMO_IN_PRODUCTION=true is explicitly set.'
      );
    }
  }
  ```
- **Automated Verification:** `src/server/extraction/__tests__/demo-safe.test.ts` (16 passing tests) asserts that `isDemoSafeModeActive()` throws when `NODE_ENV === 'production'` without `ALLOW_DEMO_IN_PRODUCTION`.

### Cache Lookup & Timeout Bound
- `getCachedExtraction(sha256)` checks in-memory cache and `extraction_cache` table by document SHA-256 hash.
- Bounded by a strict 10,000ms timeout using `Promise.race` (`ExtractionCacheTimeoutError`).
- Visible UI indicator: `DemoSafeBadge.tsx` displays `"Demo safe mode"` across the benchmark page and headers whenever active.

---

## 2. Offline Fallback Extractor (Regex-Only on Text Layer)

When external AI APIs (Gemini, Anthropic) are unreachable, fail with HTTP 5xx/429, or network is completely disconnected:
- Operates strictly on the raw text layer extracted from the document buffer via `extractRawTextFromBuffer(buffer)`.
- Uses deterministic regexes for Indian GST invoices:
  - 15-character Modulo-36 GSTIN with proximity scoring (`Billed To` vs `Supplier`).
  - Invoice numbers, dates, place of supply (state codes).
  - Taxable value, CGST, SGST, IGST, cess, round-off, and grand total.
- **Safety Flags:**
  - Always flags `low_confidence: true` (`confidence: 0.40`).
  - Always sets `needs_review: true`, forcing manual CA inspection.
  - Generates warning flag: `low_confidence: Extraction performed via offline regex fallback`.
  - Runs **all statutory validators** (arithmetic balance, GSTIN checksum, tax rate consistency, date sanity).
- **Automated Verification:** `src/server/extraction/__tests__/offline-fallback.test.ts` (4 passing tests) asserts that math mismatches and empty scans are flagged without crashes.

---

## 3. Demo Reset Script Robustness (`scripts/demo-reset.mjs`)

Tested in both real DB mode and offline/in-memory mode:
- **Offline / Dry-Run Mode:**
  - Validates fixtures without crashing.
  - Clears in-memory mock cache.
  - Outputs CA and client login URLs and credentials:
    - CA Staff: `ca.demo@gstsaathi.in` (http://localhost:3000/app)
    - Client: `client.demo@gstsaathi.in` (http://localhost:3000/portal)
- **Live Database Mode:**
  - Connects using service role credentials to upsert demo firm `11111111-1111-4111-8111-111111111111`, demo client `Sharma General Stores`, sample purchase invoices, 2B import, recon run, and time trials.

---

## 4. Adversarial Fixtures Regression Suite

6 adversarial bills added to `eval/fake/` (`bill-13` through `bill-18`):
1. `bill-13-prompt-injection.json`: Prompt injection in remarks ignored as plain text; statutory math preserved.
2. `bill-14-swapped-gstin-digits.json`: Modulo-36 Luhn fails, raising `supplier_gstin_invalid` flag.
3. `bill-15-thermal-slip.json`: Faded receipt routed to human review (`needs_review: true`).
4. `bill-16-composition-bill-of-supply.json`: Identified as Section 10 bill of supply with 0 ITC eligible.
5. `bill-17-credit-note.json`: Identified as Section 34 credit note.
6. `bill-18-blank-page.json`: Empty scan handled gracefully without crash, flagged for review.

Verified via `src/server/extraction/__tests__/adversarial-fixtures.test.ts` (6 passing tests).

---

## 5. Review Conclusion

**Verdict: FULLY COMPLIANT (PASS)**  
Offline fallback, demo safe-mode, timeout bounds, and offline demo reset provide complete resilience when the network or model providers are offline.
