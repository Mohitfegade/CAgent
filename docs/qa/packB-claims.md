# Pack B Audit Report — R1 (Claims, Wording & Honesty Audit)

**Reviewer:** Step 3 Read-Only Reviewer R1 (Claims, Wording & Honesty)  
**Date:** 2026-11-12  
**Scope:** `docs/AGENT_HEADER.md`, landing/marketing/client/legal UI copy (`src/app/page.tsx`, `src/components/sections/*.tsx`, `src/components/layout/{Header,Footer}.tsx`, `src/config/site.ts`, `src/components/clients/{ComingNext,DetailTabs}.tsx`, `src/app/{privacy,terms}/page.tsx`, `src/app/(app)/app/page.tsx`), `README.md`, `.env.example`, `docs/STORY.md`, `docs/DEMO_SCRIPT.md`, `docs/PITCH.md`, `docs/DECK_OUTLINE.md`, and repo-wide `git grep` checks across `src/` and `docs/`.

---

## Executive Summary

| Category | Status | Summary |
|---|---|---|
| **IMS Cutoff & Section 50 Statutory Wording (UI + Pitch/Story Docs)** | **PASS** (UI, `README.md`, `STORY.md`, `DEMO_SCRIPT.md`, `PITCH.md`, `DECK_OUTLINE.md`) / **FAIL [P1]** (legacy `docs/`) | Zero occurrences of `"IMS is mandatory since April 2026"` in `src/` or `docs/`. All UI and pitch/story docs use `"Interest under Section 50"` without fixed `%` rates. However, legacy docs (`docs/DATA_MODEL.md`, `docs/DECISIONS.md`, `docs/RULES_TO_VERIFY.md`) still state hardcoded `18%` / `24%` Section 50 interest rates. |
| **Product Boundaries (Human Filing, No Live GSTN/GSP, No Payment Gateway, No `/api/cron/extract`)** | **PASS** | Landing pages, `terms/page.tsx`, `README.md`, and all pitch/story docs accurately state file-based GSTR-2B import, zero live GSTN/GSP, no payment processing in pilot, and `POST /api/extraction/run`. |
| **`[MEASURE]` Discipline & Synthetic Eval Labeling** | **PASS** | Unmeasured operational/field claims consistently use `[MEASURE: ...]` placeholders, and `extraction:eval` / `recon:eval` are explicitly labeled as offline synthetic fixture evals (`provider: mock`). |
| **Codebase Reality vs Claimed Counts (`PITCH.md`, `DECK_OUTLINE.md`, `STORY.md`, `DEMO_SCRIPT.md`)** | **FAIL [P1]** | Multiple docs cite stale verification counts: `768` tests / `55` files (actual `npm test`: **864 passed, 4 skipped across 69 files**), `351` columns / `18` migrations (actual `check:schema`: **27 tables, 352 columns across 24 migrations**), `119` token files (actual `check-tokens`: **124 files**), `524` pgTAP assertions (actual `supabase/tests/*.sql` plan sum: **541**), and `52 ms` / `146 ms` eval times (committed JSONs: **39 ms** / **123 ms**). |
| **UI Implemented-vs-Planned Honesty (`DetailTabs.tsx`, `ComingNext.tsx`, `app/page.tsx`)** | **FAIL [P2]** | `DetailTabs.tsx` renders `<ComingNext>` for Returns with `"Review auto-drafted returns..."` and inherits a stale default `scopeNotice` claiming upload/tax features are not connected yet; `src/app/(app)/app/page.tsx` Step 3 onboarding card refers to `"review drafted returns before filing"` as part of live workflow; `privacy/page.tsx` makes unverified India-hosting / TLS 1.3 assertions without a physical DPDP address. |

---

## Ground-Truth Baseline (Executed / Verified During Audit)

| Check / Artifact | Command / Source | Verified Output in Repo |
|---|---|---|
| **Vitest Suite** | `npm test` (`vitest run`) | `Test Files  65 passed \| 4 skipped (69)` · `Tests  864 passed \| 4 skipped (868)` (4 skipped files are `*.realdb.test.ts`) |
| **Schema Sync** | `npm run check:schema` (`scripts/check-schema-sync.mjs`) | `27/27` tables, `352/352` columns verified across `24` migration files |
| **Design Tokens** | `npm run check-tokens` (`scripts/check-tokens.mjs`) | `124` files scanned under `src/app` and `src/components`; `0` disallowed hex or `rgb`/`rgba`/`hsl`/`hsla` patterns (`18` allowlisted entries) |
| **Typecheck & Lint** | `npm run typecheck`, `npm run lint` | `tsc --noEmit`: `0` errors · `eslint`: `0` errors, `14` warnings |
| **pgTAP Plan Sum** | `Select-String "select plan(" supabase/tests/*.sql` | `541` planned assertions across `11` files (`30+53+54+36+38+45+73+24+82+60+46`) |
| **Synthetic Extraction Eval** | `eval/results/eval-extraction.json` (`provider: "mock"`) | `total_bills: 12`, `processing_time_ms: 39`, `normalized_match_rate: 98.33`, `routing_accuracy: 75`, `silent_error_rate: 0`, `avg_cost_inr_per_bill: 0.0363` |
| **Synthetic Recon Eval** | `eval/results/eval-recon.json` | `execution_time_ms: 123`, `total_ground_truth_records: 560` (`535` invoices vs `520` 2B), `overall_micro.f1: 1`, `overall_macro.f1: 1`, `total_itc_at_risk: 52200`, `total_invoices_at_risk: 40` |
| **Screenshots Folder** | `Test-Path docs/screenshots` | `False` (`README.md:156` states `docs/screenshots/ is not yet populated in this repo`) |

---

## Detailed Findings

### P1 — High-Priority Findings (Factual / Statutory Accuracy Mismatches)

#### [FAIL — P1] 1. Stale Vitest File & Test Counts (`55` files / `768` tests vs actual `69` files / `864` passed, `4` skipped)
- **Files & Evidence:**
  - `docs/PITCH.md:83`: ``and `npm test` executes **768 mocked Vitest tests across 55 files**.``
  - `docs/PITCH.md:104`: `` `npm test` (`55/55` files, `768/768` mocked unit/integration tests passing)``
  - `docs/DECK_OUTLINE.md:116`: `` `npm test` passes **768/768 tests across 55 files** (`0` skipped, mocked Supabase & LLM `fetch`).``
  - `docs/STORY.md:305`: ``| **Unit & Integration Test Suite** | `npm test` (`vitest run`) | Mocked Supabase & LLM `fetch` | **55/55 files, 768/768 tests passed** (`0` skipped, `0` failed) |``
  - `docs/DEMO_SCRIPT.md:149`: `` `npm test` (`55` files, `768/768` tests passed).``
  - `docs/DEMO_SCRIPT.md:154`: `"and 768 passing unit and integration tests"`
- **Reality:** Running `npm test` executes `69` test files (`65 passed | 4 skipped`) and `868` tests (`864 passed | 4 skipped`).
- **Remediation:** Update all 6 references to `65/69 files passed (4 skipped)` and `864/868 tests passed, 4 skipped (real-DB integration suites requiring local Supabase)`.

#### [FAIL — P1] 2. Stale Schema Column & Migration Counts (`351` columns / `18` migrations vs actual `352` columns / `24` migrations)
- **Files & Evidence:**
  - `docs/PITCH.md:104`: `` `npm run check:schema` (`27/27` tables, `351/351` columns synced across `18` migrations)``
  - `docs/DECK_OUTLINE.md:71`: ``to Supabase tables (`27` tables, `18` migrations).``
  - `docs/DECK_OUTLINE.md:115`: `` `npm run check:schema` (`27/27` tables, `351/351` columns synced).``
  - `docs/DEMO_SCRIPT.md:149`: `` `npm run check:schema` (`27/27` tables, `351/351` columns)``
  - `docs/DEMO_SCRIPT.md:154`: `"schema-sync verification across 27 tables and 351 columns"`
- **Reality:** `npm run check:schema` outputs: `Found 27 table(s) defined across 24 migration file(s).` and `Schema verification (27/27 tables, 352/352 columns verified)`.
- **Remediation:** Update `351` columns to `352` columns and `18` migrations to `24` migrations across `docs/PITCH.md`, `docs/DECK_OUTLINE.md`, and `docs/DEMO_SCRIPT.md`.

#### [FAIL — P1] 3. Stale pgTAP Assertion Count (`524` vs actual `541` planned assertions)
- **Files & Evidence:**
  - `docs/PITCH.md:83`: ``and the **524 pgTAP assertions** (`npm run db:reset`, `npm run db:test`)``
  - `docs/DECK_OUTLINE.md:120`: `` `npm run db:reset` & `db:test` (`524` pgTAP assertions) are `NOT RUN` locally without Docker/Postgres``
  - `docs/DECK_OUTLINE.md:160`: ``Execute `npm run db:reset && npm run db:test` (`524` pgTAP assertions)``
  - `docs/STORY.md:305`: ``PostgreSQL pgTAP suite (`npm run db:test`, 524 assertions across 11 files) is **`NOT RUN`** locally when Docker/Supabase is absent``
  - `docs/DEMO_SCRIPT.md:150`: `` `npm run db:reset` / `db:test` (`524` pgTAP assertions) is `NOT RUN` locally without Docker/Postgres``
- **Reality:** The 11 files in `supabase/tests/*.sql` declare `541` planned assertions (`select plan(...)` sum = `541`).
- **Remediation:** Update `524` to `541` planned pgTAP assertions across `11` files while retaining the `NOT RUN` disclosure.

#### [FAIL — P1] 4. Hardcoded Section 50 Interest Rates (`18%` / `24%`) in Legacy Technical Docs
- **Rule Violated:** `docs/AGENT_HEADER.md:87-89` (`"PROHIBITED: NEVER state a specific fixed interest rate (e.g., do not say '18% interest per annum' or '24% interest under GST'). MANDATORY: ALWAYS state: 'Interest under Section 50'"`).
- **Files & Evidence:**
  - `docs/DATA_MODEL.md:1531`: `"preventing illegal credit availing that could attract 24% interest and penalties under Section 122."`
  - `docs/DECISIONS.md:176`: `"wrongful availing or utilization of Input Tax Credit (ITC) attracts mandatory 18% or 24% annual interest plus penalties ranging from 10% to 100% of the tax evaded."`
  - `docs/RULES_TO_VERIFY.md:237`: ``- **Interest Calculation**: Payable under Section 50 at 18% p.a. starting from the date of availing ITC up to the date of reversal.``
  - `docs/RULES_TO_VERIFY.md:249`: ``ReversalTrigger --> IntCalc["Calculate 18% p.a. Interest under Sec 50"]``
  - *(Note: `docs/RULES_TO_VERIFY.md:21, 138, 141, 144, 149, 150, 164` also discuss `18% p.a.` and `24% p.a.` as legal history/audit debate while contradicting its own warning at line 133.)*
- **Remediation:** Replace fixed interest percentages in `docs/DATA_MODEL.md:1531`, `docs/DECISIONS.md:176`, and `docs/RULES_TO_VERIFY.md:237, 249` with `"Interest under Section 50"`, and clarify in `docs/RULES_TO_VERIFY.md` `RULE-03` that specific percentage rates are cited solely as unverified historical statute references, not runtime UI/engine text.

---

### P2 — Medium-Priority Findings (Stale Counts, Unbuilt Copy & Minor Discrepancies)

#### [FAIL — P2] 5. Stale `check-tokens` Scanned File Count (`119` vs actual `124` files)
- **Files & Evidence:**
  - `docs/PITCH.md:104`: `` `npm run check-tokens` (`0` disallowed hex tokens across `119` files)``
  - `docs/DECK_OUTLINE.md:115`: `` `npm run check-tokens` (`0` violations across `119` files)``
  - `docs/DEMO_SCRIPT.md:149`: `` `npm run check-tokens` (`0` violations across `119` files)``
- **Reality:** `npm run check-tokens` scans **`124` files** under `src/app` and `src/components` for both hex and `rgb/rgba/hsl/hsla` patterns.
- **Remediation:** Update `119` files to `124` files (and note hex + `rgb`/`rgba`/`hsl`/`hsla` coverage).

#### [FAIL — P2] 6. Stale Synthetic Eval Execution Timings (`52 ms` / `146 ms` vs `39 ms` / `123 ms` in Committed Results)
- **Files & Evidence:**
  - `docs/PITCH.md:34`: `` `mock` provider runs locally (`52 ms` on 12 synthetic fixtures)``
  - `docs/PITCH.md:104`: `` `npm run extraction:eval` (`12` synthetic fixtures, `provider: mock`, `52 ms`...) ... `npm run recon:eval` (`560` synthetic ground-truth items in `146 ms`...)``
  - `docs/DECK_OUTLINE.md:118-119`: `` `52 ms` ... `146 ms` ``
  - `docs/STORY.md:303-304`: `` **`52 ms`** total ... **`146 ms`** total``
  - `docs/DEMO_SCRIPT.md:112, 116`: `` `146 ms` ... `52 ms` ``
- **Reality:** Committed JSON outputs report `"processing_time_ms": 39` (`eval/results/eval-extraction.json:7`) and `"execution_time_ms": 123` (`eval/results/eval-recon.json:4`).
- **Remediation:** Update timings to `39 ms` and `123 ms` (or state `"~39 ms (local run; varies by host)"`) to match the committed JSON files.

#### [FAIL — P2] 7. Stale `ComingNext` Default `scopeNotice` & `"auto-drafted returns"` Copy on Returns Tab
- **Files & Evidence:**
  - `src/components/clients/DetailTabs.tsx:312-315`:
    ```tsx
    <ComingNext
      title="Draft GSTR-1 and GSTR-3B returns"
      description="Review auto-drafted returns, preview tax liabilities and input tax credit, and export JSON for human portal filing."
    />
    ```
  - `src/components/clients/ComingNext.tsx:12`:
    `scopeNotice = 'This milestone focuses on client onboarding and owner access. Upload and tax processing features will connect here next.'`
- **Issue:** Because `DetailTabs.tsx` omits `scopeNotice`, the Returns tab displays a stale message claiming upload and tax processing are not connected yet, even though Bills, GSTR-2B, and Reconciliation are live in adjacent tabs. Also, `"auto-drafted returns"` should be avoided in favor of `"draft returns"`.
- **Remediation:** Pass an explicit `scopeNotice` on the Returns tab (stating that GSTR-1/3B return drafting and exports are `[PLANNED]` next while Bills, GSTR-2B import, and Reconciliation are live) and change `"auto-drafted returns"` to `"draft returns"`.

#### [FAIL — P2] 8. Overstated Return-Review / Return-Preparation Copy on Live Workspace & Footer
- **Files & Evidence:**
  - `src/app/(app)/app/page.tsx:24`: `"Manage clients and prepare GST returns for small businesses."`
  - `src/app/(app)/app/page.tsx:103-105`:
    ```tsx
    <h3 className="text-base font-semibold text-ink">Reconcile & file</h3>
    <p className="text-sm text-muted">
      Collect bills, match with government GSTR-2B, and review drafted returns before filing.
    </p>
    ```
  - `src/components/layout/Footer.tsx:18-19`:
    `"Prepares your GST return. Filing is done by the shop owner or a professional."`
- **Issue:** `M7` return drafting (`GSTR-1` / `GSTR-3B`) is not yet built (`DetailTabs.tsx` renders `<ComingNext />`), so telling accountants inside `/app` Step 3 to `"review drafted returns before filing"` misstates current live functionality.
- **Remediation:** Update `src/app/(app)/app/page.tsx:103-105` to `"Reconcile & review"` / `"Collect bills, match with government GSTR-2B, and review ITC at risk and IMS suggestions before filing."` and soften `app/page.tsx:24` and `Footer.tsx:18-19` to reference organizing purchase bills and GSTR-2B reconciliation for GST return filing.

#### [FAIL — P2] 9. Unverified Deployment Assertions & Missing Physical Address in `src/app/privacy/page.tsx`
- **Files & Evidence:**
  - `src/app/privacy/page.tsx:174-178`: `"All data is encrypted in transit using Transport Layer Security (TLS 1.3) and encrypted at rest using AES-256 standard encryption. Our servers are hosted within ISO 27001 and SOC 2 certified data center facilities located in India."`
  - `src/app/privacy/page.tsx:218-230`: Lists `Grievance & Privacy Officer` with `Email: support@gstsaathi.in` only (no physical address).
- **Issue:** India data-center residency and TLS 1.3 depend on the operator's Supabase/hosting deployment rather than repo-enforced configuration, and DPDP Grievance Officer notices typically require a physical postal contact address before public launch.
- **Remediation:** Verify hosting region (`ap-south-1` Mumbai) and TLS configuration in production before launch (or qualify accordingly) and add a registered physical address for the Grievance Officer.

#### [FAIL — P2] 10. Unused `GST_API_URL` / `GST_API_KEY` Placeholders in `.env.example` & `NEXT_PUBLIC_APP_URL` Drift
- **Files & Evidence:**
  - `.env.example:58-61`:
    ```ini
    # Optional: GST APIs & External Services
    # --------------------------------------
    # GST_API_URL=https://api.example.com/gst
    # GST_API_KEY=your-gst-api-key-here
    ```
  - `.env.example:9` & `README.md:61`: Document `NEXT_PUBLIC_APP_URL` alongside `NEXT_PUBLIC_SITE_URL`, whereas `src/lib/env.ts` only parses `NEXT_PUBLIC_SITE_URL`.
- **Issue:** `GST_API_URL` and `GST_API_KEY` are unused anywhere in `src/` or `scripts/` and conflict with the explicit `"no live GSTN/GSP integration"` boundary.
- **Remediation:** Remove `# GST_API_URL` and `# GST_API_KEY` from `.env.example` (or replace with a comment noting no live GSTN/GSP APIs are used).

#### [FAIL — P2] 11. Legacy Docs (`docs/PRODUCT_BRIEF.md`, `docs/DATA_MODEL.md`, `docs/RECONCILIATION.md`, `docs/DECISIONS.md`) Lack `[PLANNED]` Banners or Carry Pre-Refactor Benchmark/Pass Descriptions
- **Files & Evidence:**
  - `docs/PRODUCT_BRIEF.md:18, 38-60, 82-124`: Describes M4 Dispute FSM, M6 Vernacular Chasers, M7 GSTR-1/3B/Tally/Excel Exports, M8 Firm Cockpit, and Rule 37/37A/17(5) runtime calculators in present tense without `[PLANNED]` tags.
  - `docs/DATA_MODEL.md:1539-1542`: Lists pass order as `Pass 1 Exact -> Pass 2 Fuzzy Alphanumeric -> Pass 3 Period Shift -> Pass 4 Value Tolerance (±3 days)`, whereas implemented `src/lib/recon/matcher.ts` executes `P1 Exact -> P2 Value Tolerance -> P3 Period Shift -> P4 Fuzzy (±7 days)`.
  - `docs/RECONCILIATION.md:164-179` & `docs/DECISIONS.md:1215`: Cite older `550` synthetic invoices / `75ms` / `under 100ms` figures rather than current `eval/results/eval-recon.json` (`560` items, `123 ms`).
- **Remediation:** Add a brief status note at the top of `docs/PRODUCT_BRIEF.md` pointing to `README.md` / `docs/STORY.md` for Implemented vs `[PLANNED]` status, and update `DATA_MODEL.md:1539-1542` and `RECONCILIATION.md:164-179` to match `matcher.ts` and `eval-recon.json`.

---

## Passing Checks (Verified Clean)

| Check Area | Inspected Files & Lines | Verdict & Evidence |
|---|---|---|
| **Landing Hero, HowItWorks, WhatItChecks, Audience, FinalCta** | `src/app/page.tsx:1-31`, `src/components/sections/Hero.tsx:11-27`, `HowItWorks.tsx:11-32`, `WhatItChecks.tsx:10-31`, `Audience.tsx:5-16`, `FinalCta.tsx:15-30`, `Header.tsx:11-60`, `site.ts:27-45` | **PASS** — Accurately describes bill uploads, extraction/math validation, GSTR-2B JSON/CSV matching, near-matches/period shifts, ITC at risk, rule citations, and manual human portal filing (`"Nothing is filed automatically"`). Zero Rule 42/43 calculator, late-fee calculator, or live GSTN claims. |
| **IMS 14th Cutoff Wording** | `Problem.tsx:15-17`, `WhatItChecks.tsx:27-29`, `Gstr2bUploadCard.tsx:238`, `ImsCountdownBanner.tsx:64`, `README.md:150`, `STORY.md:117`, `DEMO_SCRIPT.md:61`, `PITCH.md:21`, `DECK_OUTLINE.md:48` | **PASS** — Every user-facing screen and doc uses the exact mandated phrasing: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."* Zero occurrences of `"IMS is mandatory since April 2026"` anywhere in `src/` or `docs/`. |
| **Section 50 Wording in UI & Pitch/Story Docs** | `Problem.tsx:11-12`, `classifier.ts:114-116`, `README.md:149`, `STORY.md:77,79,224,242`, `DEMO_SCRIPT.md:59,67,167`, `PITCH.md:13,68,94`, `DECK_OUTLINE.md:32` | **PASS** — Consistently states *"Interest under Section 50"* with zero fixed percentage claims (`18%` / `24%`) in UI or pitch/story/README docs. |
| **Terms of Service** | `src/app/terms/page.tsx:61-70, 99-105, 141-146` | **PASS** — Explicitly states GST Saathi does not connect to GSTN APIs, does not file returns, and does not process in-app payments or subscription billing during pilot. |
| **`/api/cron/extract` Check** | `README.md:78`, `src/app/api/extraction/run/route.ts` | **PASS** — `README.md:78` accurately documents `POST /api/extraction/run` and explicitly notes `"There is no /api/cron/extract route."` Zero stale `/api/cron/extract` claims in `src/`, `.env.example`, or pitch/story docs. |
| **`[MEASURE]` & Eval Honesty** | `README.md:131-133`, `STORY.md:6,42,72-80,296-316`, `DEMO_SCRIPT.md:20,35,59,112,116,151`, `PITCH.md:9-13,71-72,104`, `DECK_OUTLINE.md:3,30-33,120,160-162` | **PASS** — Unmeasured operational figures (`hours saved`, `ITC leakage`, `ASMT-10 frequency`, `client count`) use `[MEASURE: ...]` placeholders; synthetic evals explicitly note `provider: mock` (12 bills) and synthetic GSTR-2B fixtures (560 items); `TODO(CA-VERIFY)` and `verified_by_ca: false` are candidly disclosed. |
| **Unbuilt Modules Labeled `[PLANNED]` in Pitch/Story/README** | `README.md:100-107`, `STORY.md:156-170,247-291`, `DEMO_SCRIPT.md:120-139`, `PITCH.md:40-49,92`, `DECK_OUTLINE.md:135-144` | **PASS** — M4 Dispute Case FSM, M5 Return Gate Modal, M6 Vernacular Chasers/Voice Scripts, M7 Return/Tally/Excel Exports, M8 Cross-Client KPIs/Calendar/Rule 37/42/43/17(5) calculators, and M9 `/benchmark` UI are consistently labeled `[PLANNED]`. |
