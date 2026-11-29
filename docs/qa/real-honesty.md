# Lane N — Honesty & Reality Audit (`real-honesty.md`)

**Audit Date:** 2026-11-12  
**Target Repository:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Scope:** Read-only code-vs-claims verification across landing UI, app UI, `README.md`, `src/`, and `docs/`.

---

## Executive Summary

| Audit Area | Verdict | Key Finding |
| :--- | :---: | :--- |
| **1. Doc Inventory** | **PARTIAL** | `docs/PITCH.md` and `docs/DECK_OUTLINE.md` **do not exist** (nor does `docs/BENCHMARKS.md`, referenced in `docs/PROMPT_PLAN.md:411,426`). |
| **2. Repo Claims vs Code** | **FAIL** | Multiple core capabilities advertised on the landing page, `PRODUCT_BRIEF.md`, `STORY.md`, and `DEMO_SCRIPT.md` are **unimplemented** (return drafting/exports, vernacular WhatsApp chasers & voice scripts, dispute workflow, Rule 37/42/43 & Section 17(5), late-fee calculator, shopkeeper tax-due view, firm cockpit). Landing page `Problem.tsx:12-13` quotes `"18% a year"` in violation of the repo's own Section 50 policy. `STORY.md:600-608` publishes fabricated unmeasured benchmarks (`99.8%` accuracy, `10,000/min`, `45 to 60 Minutes`, `8%–12%` profit loss). Current evals (`eval-summary.json`) ran on `provider: "mock"` across 12 synthetic fixtures. |
| **3. Placeholders / Mocks / Fallbacks** | **WARN** | `src/lib/review/supplier-queries.ts` silently falls back to hardcoded `KNOWN_MOCK_SUPPLIERS` / synthetic history on **any** DB error even outside demo mode. `src/lib/review/actions.ts:743-761` bypasses the `approve_invoice` RPC on error via `"Offline / mock fallback"`. `EXTRACTION_PROVIDER` defaults to `'mock'` (`src/lib/env.ts:37`). `parse-json.ts:5` has an unresolved `TODO(CA-VERIFY)`. |
| **4. Hardcoded Product Names** | **WARN** | **9** non-test lines outside `src/config/site.ts` hardcode `"GST Saathi"` or `"gstsaathi.in"` (plus **11** occurrences inside test files). |
| **5. Hex Colours (`src/app`, `src/components`)** | **PASS (WITH ALLOWLIST)** | **16** semantic token definitions in `src/app/globals.css:4-23` and **2** Satori allowlisted hex values in `src/app/icon.tsx:20-21`. **0** disallowed hex or `rgb`/`hsl` values in components/pages. |
| **6. "Coming next" / Stubs in UI** | **FAIL** | Active `<ComingNext>` stub in Client Detail **Returns** tab (`DetailTabs.tsx:310-317`, `ComingNext.tsx:9-35`); stale `"Coming next"` copy in `src/lib/clients/messages.ts:252-257`. |
| **7. Dead Links (`href=`)** | **PASS (UI) / WARN (DOCS)** | **0** dead `href`, `router.push`, or `redirect` targets in `src/app/` and `src/components/`. Note: `/app/admin/rules` is an unlinked orphan admin route; `README.md:289` documents non-existent `/api/cron/extract` (actual route is `/api/extraction/run`); `PROMPT_PLAN.md:425` references non-existent `scripts/benchmark-extraction.mjs`. |

---

## Task 1 — Document Inventory & Surface Copy Reality Check

### 1.1 Requested Document Existence Matrix

| Requested File / Surface | Status | Verified Path / Notes |
| :--- | :---: | :--- |
| `README.md` | **EXISTS** | `README.md` (326 lines) |
| Landing Page (`src/app/page.tsx` + sections) | **EXISTS** | `src/app/page.tsx`, `src/components/layout/{Header,Footer}.tsx`, `src/components/sections/{Hero,Problem,HowItWorks,WhatItChecks,Audience,FinalCta}.tsx` |
| `docs/PITCH.md` | **MISSING** | File does not exist in `docs/`. |
| `docs/DECK_OUTLINE.md` | **MISSING** | File does not exist in `docs/`. |
| `docs/PRODUCT_BRIEF.md` | **EXISTS** | `docs/PRODUCT_BRIEF.md` (161 lines) |
| `docs/STORY.md` | **EXISTS** | `docs/STORY.md` (729 lines) |
| `docs/DEMO_SCRIPT.md` | **EXISTS** | `docs/DEMO_SCRIPT.md` (261 lines) |
| *(Additional doc ref)* `docs/BENCHMARKS.md` | **MISSING** | Referenced in `docs/PROMPT_PLAN.md:411,426`, does not exist in `docs/`. |

### 1.2 Surface-by-Surface Copy Reality Check

1. **Landing Page (`src/components/sections/*`)**:
   - `Hero.tsx:15` claims `"We read them, match them with GSTR-2B and prepare the return."` and `HowItWorks.tsx:30` claims `"Download the drafted return."` — **CONTRADICTED**: Return drafting & downloads are stubbed with `<ComingNext>` (`src/components/clients/DetailTabs.tsx:310-317`).
   - `Problem.tsx:12-13` states `"18% a year — interest on tax paid late"` — **VIOLATES** the repo's own legal rule (`docs/AGENT_HEADER.md:87-89`, `docs/RECONCILIATION.md:13`).
   - `WhatItChecks.tsx:21-22` claims `"Shops selling both tax-free and taxable items / We work out the credit that must be reversed."` — **UNIMPLEMENTED**: No CGST Rule 42/43 proportional reversal logic exists in `src/`.
   - `WhatItChecks.tsx:25-27` claims `"Deadlines and late-fee risk. Highlights approaching due dates to keep your filings penalty-free."` — **PARTIAL**: Due-date calculation exists in `src/lib/period.ts:149,192` and an IMS 14th countdown banner renders inside the client reconciliation tab (`ImsCountdownBanner.tsx`), but **no late-fee calculator or proactive deadline alert generator** exists in `src/`.
   - `Audience.tsx:14` promises shop owners `"See in simple words what is due."` — **CONTRADICTED**: `src/app/(portal)/portal/page.tsx:349-426` and `src/app/(portal)/portal/bills/page.tsx` show only uploaded bill status counts (`Total sent`, `Checked`, `Being read`, `Needs a look`), with zero tax payable or cash-due figures.
2. **Legal Pages (`src/app/privacy/page.tsx`, `src/app/terms/page.tsx`)**:
   - `privacy/page.tsx:161` states data is used `"To generate draft computation sheets for GSTR-1 and GSTR-3B."` and `terms/page.tsx:64-65,97` describes `"prepare return drafts"` / `"Preparing draft summaries for GSTR-1 and GSTR-3B filings"` — forward-looking relative to current code (`DetailTabs.tsx:310-317`).
   - `terms/page.tsx:100-104` accurately states: `"We do not submit filings directly to the GST Network (GSTN)."`
   - `terms/page.tsx:144` mentions `"Payments are processed through secure Indian payment gateways"` — no billing or payment integration exists in `src/`.

---

## Task 2 — Repo-Wide Claim Verification (`README.md`, `src/`, `docs/`)

### 2.1 Interest Rate Claims (`18%`, `24%`, `p.a.`) vs. Section 50 Policy

Repo policy (`docs/AGENT_HEADER.md:87-89`, `docs/DEMO_SCRIPT.md:158,254`, `docs/RECONCILIATION.md:13`, `docs/RULES_TO_VERIFY.md:133`) states: **NEVER quote a fixed percentage like 18% or 24%; always say *"Interest under Section 50."***

| Location | Verbatim Claim | Status |
| :--- | :--- | :--- |
| `src/components/sections/Problem.tsx:12-13` | `figure: "18% a year"`, `description: "interest on tax paid late"` | **VIOLATION (Live UI)** |
| `docs/DECISIONS.md:176` | `"attracts mandatory 18% or 24% annual interest plus penalties"` | **VIOLATION (Doc)** |
| `docs/DATA_MODEL.md:1531` | `"preventing illegal credit availing that could attract 24% interest and penalties under Section 122."` | **VIOLATION (Doc)** |
| `docs/RULES_TO_VERIFY.md:237` | `"Payable under Section 50 at 18% p.a. starting from the date of availing ITC"` | **VIOLATION (Doc)** |
| `docs/RULES_TO_VERIFY.md:249` | `ReversalTrigger --> IntCalc["Calculate 18% p.a. Interest under Sec 50"]` | **VIOLATION (Doc)** |
| `docs/RULES_TO_VERIFY.md:21,138,141,144,149,164` | Quotes `18% p.a.` and `24% p.a.` while discussing Section 50(1)/50(3) legal conflict (contradicts its own warning on line `133`) | **CONFLICTING POLICY** |

*(Note: `18%` references for standard GST tax slab on goods/stationery in `src/lib/rules/engine.ts:86,185-187`, `docs/STORY.md:110,426`, `docs/RULES_TO_VERIFY.md:177-188` are GST rate rules, not Section 50 interest.)*

### 2.2 Accuracy, Speed, Bandwidth & Time-Saved Claims vs. Measured Reality

| Location | Claim | Verification Against Code & `eval/results/` |
| :--- | :--- | :--- |
| `docs/STORY.md:602` | `Time Spent per Client Month: 4.5 to 6.5 Hours -> 45 to 60 Minutes` | **UNMEASURED / FABRICATED** (No `[MEASURE]` tag; zero practitioner time-study in repo; contrast `DEMO_SCRIPT.md:217,227` which correctly uses `[MEASURE]` placeholders). |
| `docs/STORY.md:603` | `Invoice Reconciliation Speed: 40 invoices / hour -> 10,000 / minute` | **UNMEASURED** (`eval/results/recon.json:3-6` measured `50 ms` for `525` purchase invoices vs `510` GSTR-2B records — a synthetic in-memory dataset; `10,000/min` is unsubstantiated as an end-to-end DB benchmark). |
| `docs/STORY.md:604` | `Average ITC Leakage per Year: ₹65,000 - ₹1,80,000 / client -> < ₹2,500 / client` | **UNMEASURED / FABRICATED** (No client cohort study). |
| `docs/STORY.md:605` | `Reconciliation Accuracy Rate: 88% - 92% (Human Fatigue) -> 99.8% (Multi-Pass)` | **UNMEASURED / FABRICATED** (`eval/results/recon.json:7-16` achieved `f1: 1` only on synthetic generator fixtures; `99.8%` on real books is unmeasured, and `"88% - 92%"` human baseline is uncited). |
| `docs/STORY.md:606` | `IMS Deemed Acceptance Errors: Common -> 0% (Rule Triage)` | **UNMEASURED / UNSUPPORTED** (Advisory banners exist, not a zero-error guarantee). |
| `docs/STORY.md:607` | `ASMT-10 Notice Exposure Rate: 14% of clients annually -> < 0.5% of clients` | **UNMEASURED / FABRICATED** |
| `docs/STORY.md:608` | `Audit Trail Readiness Score: Manual Files (Slow) -> 100% Cryptographic` | **OVERSTATED** (Migration `170` hashes recon runs/decisions via SHA-256, and `audit_events` logs table mutations, but M5 Return Approval Seal and immutable return packs do not exist). |
| `docs/STORY.md:81-103` | `"8% to 12% of net annual profit"` eroded (`5%–8%` lost ITC, `2%–3%` penalties, `1%–2%` fees) | **UNMEASURED / UNCITED** |
| `docs/DECISIONS.md:995` | `"reduce average review time from 45 seconds to < 10 seconds per clean invoice"` | **UNMEASURED** |
| `docs/DECISIONS.md:747`, `docs/UPLOADS.md:199` | `"~85%–95% bandwidth reduction"` from 2000px JPEG downscaling | **UNMEASURED** (No image-compression benchmark captured in `eval/`). |
| `docs/DECISIONS.md:224` | `"guaranteeing 0% schema rejection rate on the portal"` | **CONTRADICTED** (GSTR-1 / GSTR-3B JSON exporters do not exist in `src/`). |
| `README.md:304,319` & `eval/results/eval-summary.json:2-22` | `eval-summary.json` shows `100%` match & `100%` routing accuracy in `2 ms` | **MISLEADING IF CITED AS REAL OCR**: `eval/results/eval-summary.json:3` ran with `"provider": "mock"`, NOT `gemini` or `anthropic` on real bill images. |

### 2.3 "Live", "Real-Time", "Automated", "Integrated", "GSTN", "WhatsApp", "Voice" Claims

#### Honest Boundaries Confirmed in Code
- **No live GSTN / GSP API integration**: Explicitly disclaimed in `docs/AGENT_HEADER.md:40`, `docs/PRODUCT_BRIEF.md:138`, `docs/STORY.md:640`, `src/app/terms/page.tsx:101-102`. Verified in code: `src/lib/adapters/gstin-verifier.ts:135-143` returns offline mock/unknown filing status; GSTR-2B ingestion (`src/lib/gstr2b/`) uses file uploads only.
- **No automatic GST portal filing**: Explicitly disclaimed in `HowItWorks.tsx:30`, `Footer.tsx:18-19`, `terms/page.tsx:100-104`, `docs/STORY.md:635`.

#### Contradicted / Unimplemented Feature Claims

| Feature Claimed | Claim Locations | Actual Codebase Reality |
| :--- | :--- | :--- |
| **M7: Return Drafting & Exports (GSTR-1 JSON, GSTR-3B, Tally Prime XML, Excel)** | `Hero.tsx:15`; `HowItWorks.tsx:30`; `privacy/page.tsx:161`; `terms/page.tsx:64,97`; `docs/PRODUCT_BRIEF.md:18,109-112`; `docs/STORY.md:240-243,525-558`; `docs/DEMO_SCRIPT.md:170-179,193-196`; `docs/PROMPT_PLAN.md:304,320-321` | **UNIMPLEMENTED**: `src/components/clients/DetailTabs.tsx:310-317` renders `<ComingNext title="Draft GSTR-1 and GSTR-3B returns" />`. Zero GSTR-1/3B JSON builders, Tally XML builders, or Excel exporters exist in `src/`. (`return_drafts` table exists in SQL migrations only.) |
| **M6: Vernacular WhatsApp Chasers & Voice Call Scripts (Marathi, Hindi, English)** | `docs/PRODUCT_BRIEF.md:59,104-107`; `docs/STORY.md:238-239,271,481-521,690`; `docs/DEMO_SCRIPT.md:133-134,151-153` (`"Copy Reminder Text"` toast); `docs/PROMPT_PLAN.md:25,48,363-394` | **UNIMPLEMENTED**: `src/lib/chasers/*` and `src/components/chasers/*` do not exist. The only WhatsApp functionality in `src/` is `wa.me/?text=...` for **shop-owner portal invite links** (`src/components/clients/OwnerAccess.tsx:183,256-262`; `src/lib/clients/messages.ts:186,194`). Zero voice call scripts exist anywhere in `src/`. |
| **M4: Supplier Dispute Case State Machine** | `docs/PRODUCT_BRIEF.md:59,90-94`; `docs/STORY.md:270-271,396-429` (`DETECTED -> CASE_OPENED -> CONTACTED -> RESOLVED -> CLOSED`); `docs/DEMO_SCRIPT.md:132,149` | **UNIMPLEMENTED**: Only a `user_decision` enum (`'none' | 'accepted' | 'disputed' | 'ignored'`) via `DecisionButtons.tsx` on `reconciliation_results`. No dispute case entity or workflow exists. |
| **M5: Pre-Filing Human Approval Gate Modal & Return Seal** | `docs/PRODUCT_BRIEF.md:96-102`; `docs/STORY.md:451-477`; `docs/DEMO_SCRIPT.md:171-176,187-191` | **UNIMPLEMENTED**: No pre-filing approval modal or signed return pack export exists. *(Recon runs/decisions hash SHA-256 in migration `170`, and `audit_events` triggers log DB edits, which is only partial.)* |
| **M8: CA Multi-Client Cockpit (52/64 client cards, filing status funnel, firm-wide ITC at risk)** | `docs/PRODUCT_BRIEF.md:114-117`; `docs/STORY.md:561-589`; `docs/DEMO_SCRIPT.md:180` (`"52 client cards"`, `"3 Ready to File"`, `"48 Matched"`, `"1 Action Required"`) | **CONTRADICTED**: `src/app/(app)/app/page.tsx:29-108` renders only a single `Active clients` integer count and 3 static onboarding guide cards. (`ImsCountdownBanner` and `SupplierReliabilityPanel` exist only per-client inside `/app/clients/[id]/reconciliation`.) |
| **Rule 37 (180-Day Unpaid Aging) & Section 17(5) Blocked Credits** | `docs/PRODUCT_BRIEF.md:86-88`; `docs/STORY.md:364,389-393`; `docs/DATA_MODEL.md:1531`; `docs/PROMPT_PLAN.md:321` | **UNIMPLEMENTED IN ENGINE**: Parameters exist only in static rule metadata (`rules/statutory_deadlines.json`), not executed in `src/lib/recon/itc-risk.ts` or `classifier.ts`. |
| **Rule 42/43 Mixed Taxable/Exempt Reversal & Late-Fee Calculator** | `src/components/sections/WhatItChecks.tsx:21-27`; `src/components/sections/Problem.tsx:8-9` | **UNIMPLEMENTED**: Zero Rule 42/43 reversal or late-fee computation logic exists in `src/`. |
| **Shopkeeper Multilingual UI & PMT-06 / Tax Payable Card** | `Audience.tsx:14`; `docs/PRODUCT_BRIEF.md:38-41`; `docs/STORY.md:173,193-205`; `docs/AUTH.md:133` | **CONTRADICTED**: `src/app/(portal)/portal/page.tsx` and `/portal/bills` are English-only and display only business details + bill upload counts (`Total sent`, `Checked`, `Being read`, `Needs a look`). Zero tax-due or PMT-06 challan views exist. |
| **Reconciliation Pass Order & Pass-1 Tolerance** | `docs/PRODUCT_BRIEF.md:69-71`; `docs/STORY.md:318-333`; `docs/DEMO_SCRIPT.md:106-109` (Pass 2 = Fuzzy, Pass 3 = Tolerance, Pass 4 = Period Shift; Pass 1 `<= ₹1`) | **MISMATCH WITH CODE**: `src/lib/recon/matcher.ts:5-8,220-375` implements Pass 1 Exact (`< 0.01`, NOT `₹1`) -> Pass 2 Value Tolerance (`<= 1`) -> Pass 3 Period Shift -> Pass 4 Fuzzy (Levenshtein `<= 2`, `±7 days`). |
| **Automated Cron Route & Extraction Provider Default** | `README.md:261,272,286,289` | **INACCURATE**: `README.md:289` references `/api/cron/extract` (**does not exist**; actual route is `src/app/api/extraction/run/route.ts`). `EXTRACTION_PROVIDER` defaults to `'mock'` (`src/lib/env.ts:37,115`), silently falling back to mock if API keys are missing (`src/server/extraction/providers/index.ts:42-50`). |
| **Script & File Refs in Docs** | `README.md:49-83`, `docs/PROMPT_PLAN.md:411,425-426` | **OUTDATED / MISSING**: `README.md` folder map omits `eval/`, `rules/`, `src/server/`, `src/tests/`. `PROMPT_PLAN.md:425` cites `node scripts/benchmark-extraction.mjs` (actual script: `scripts/eval-extraction.mjs`) and `pnpm check-tokens` (repo uses `npm`, `npm run check-tokens`). |
| **Real-time DB / Live Alerts Claim** | `docs/DATA_MODEL.md:1090` (`"Real-time automated warnings"`), `docs/adr/0001-supabase.md:90-91,112` | **UNVERIFIED / PARTIAL**: No Supabase Realtime WebSocket subscriptions exist in `src/`; `alert_kind` exists in DB types (`database.types.ts:735`), but automated real-time alert generation/push is not implemented in `src/`. |

### 2.4 `"mandatory since April 2026"` / `"April 2026"` / `"mandatory"` Check

- **Result:** **0 violations.** Repo-wide search across `README.md`, `src/`, and `docs/` found no claims that IMS is mandatory since April 2026. The only matches are explicit guardrail reminders (`docs/AGENT_HEADER.md:82`, `docs/DEMO_SCRIPT.md:74,253`, `docs/PROMPT_PLAN.md:194`, `docs/RECONCILIATION.md:12`) and benign period example strings (`"042026"` in `Gstr2bUploadCard.tsx:134`).

---

## Task 3 — Placeholders, Stubs, Mocks & Fake Data in Non-Test `src/`

*(Test suites under `src/tests/` and `__tests__/` and fixtures under `supabase/fixtures/` & `eval/` are expected to hold synthetic data and are excluded from production defects below, though itemized where relevant.)*

### 3.1 Critical / Production-Affecting Mocks, Fallbacks & Unresolved TODOs

| File & Line | Symbol / Context | Issue |
| :--- | :--- | :--- |
| `src/lib/review/supplier-queries.ts:21-77, 93-185, 210-212, 229-231, 245-247, 253-255, 280-282, 334-336` | `KNOWN_MOCK_SUPPLIERS`, `getDeterministicMockHistory()` | **Silent mock fabrication in production paths**: Whenever a Supabase query returns an error (`lines 229-231, 245-247, 280-282`) or throws (`lines 334-336`), `getSupplierHistory()` returns fabricated suppliers (`27SUPPL1111S1Z8`, `27AABCS1429B1ZU` Apex Technologies, `27AAAAA0000A1Z5` Ganesh Stationery) or deterministic hash-invented spend/invoice counts **even when demo mode is OFF**. |
| `src/lib/review/actions.ts:743-761` | `approveCleanBatch()` — `// Offline / mock fallback` | On `approve_invoice` RPC failure, silently executes a raw `.from('invoices').update(...)` + `.from('documents').update(...)`, bypassing atomic RPC audit logging/validation. |
| `src/lib/uploads/queries.ts:264,539` | `getBillDetail()` / list queries | Swallows query errors with `// Fallback for mocks or testing environments without invoices table` and `// Graceful fallback for mock environments`. |
| `src/lib/gstr2b/parse-json.ts:5` | `TODO(CA-VERIFY)` | Unresolved `TODO(CA-VERIFY): Test and verify parser against actual downloaded production GSTR-2B` (also tracked in `docs/RULES_TO_VERIFY.md:4`). |
| `src/lib/env.ts:12,16,36-37,80-82,105-107,115` | `env` defaults | Defaults `NEXT_PUBLIC_SUPABASE_URL` to `'https://placeholder-project.supabase.co'`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `'eyJ...placeholderKey'`, and `EXTRACTION_PROVIDER` to `'mock'`. |
| `src/server/extraction/providers/index.ts:35,42,47,50,62-64` & `src/server/extraction/providers/mock.ts:10-905` | `mockProvider`, `MOCK_*` fixtures | Silently falls back to `'mock'` if `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` is missing; `mock.ts` contains hardcoded synthetic GSTINs (`27AAACH7409R1ZZ`, `27AAAAA0000A1Z5`, `27AABCS1429B1ZB`, `27AABCK8741C1ZU`, `27AAMCS3821K1ZO`). |
| `src/lib/adapters/gstin-verifier.ts:135-148` | `verifyGstin()`, `filingStatusOverrides` | Offline adapter returning configured mock filing status or `'unknown'`. |
| `src/lib/uploads/actions.ts:573` | Outdated comment `(stub)` | Line reads `// 9. Enqueue background text/data extraction (stub)` even though it actually calls `enqueueExtraction()`. |

### 3.2 Demo-Mode Gated Mock Data & Test Utilities in `src/`

| File & Line | Details |
| :--- | :--- |
| `src/lib/auth/dev-mock.ts:18,98-294` | 12 fake SME clients (`27FAKES1234A1ZJ`, `27FAKEP5678B1ZW`, etc.) and `DEV_MOCK_SESSION` (`ca.demo@gstsaathi.in`), guarded by `assertDemoMode()`. |
| `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:71-197,250-252` | `getDemoMockBillDetail()` returning hardcoded `Apex Industrial Solutions Pvt Ltd` (`27AABCA1234F1Z5`) when `demoMode && !billData`. |
| `src/app/(portal)/portal/page.tsx:62-71` | Demo-mode fallback to `RAW_DEV_CLIENTS` and `'27FAKES1234A1ZJ'`. |
| `src/proxy.ts:76-77`, `src/lib/auth/session.ts:80-81,100-101`, `src/lib/clients/queries.ts:206,265,281,315,333,344` | Demo-mode imports of `dev-mock`. |
| `src/lib/gst/gstin.ts:143` | `generateFakeGstin(stateCode?)` test/fixture helper exported in `src/lib/`. |
| `src/app/(app)/app/loading.tsx:44`, `src/app/(portal)/portal/loading.tsx:60` | Benign skeleton loading comments (`Placeholder Skeleton`, `placeholder`). |

### 3.3 UI Input `placeholder="..."` Attributes & Sample Copy

Benign HTML input hints found in:
- `src/app/(app)/app/admin/rules/RulesManager.tsx:295,310,353,368,383,419,434,449,492,507,522`
- `src/app/(auth)/forgot-password/page.tsx:114` (`"ca@example.com"`)
- `src/app/(auth)/login/page.tsx:152,183,252,322` (`"ca@example.com"`, `"123456"`)
- `src/app/(auth)/reset-password/page.tsx:74,104`
- `src/app/(auth)/signup/page.tsx:81,108,141,185` (`"Ramesh Patel"`, `"ramesh@example.com"`, `"Patel & Associates"`)
- `src/app/(auth)/invite/[token]/page.tsx:242,279` (`"owner@shopname.in"`, `"••••••"`)
- `src/app/(app)/app/clients/[id]/bills/[docId]/ReviewWorkspace.tsx:610` (`"27AAAAA0000A1Z5"`)
- `src/components/clients/ClientFormFields.tsx:204,222,241` (`"e.g. 27ABCDE1234F1Z5"`)
- `src/lib/clients/messages.ts:54,59,64,218` (`"27AAAAA0000A1Z5"`)
- `src/components/gstr2b/Gstr2bUploadCard.tsx:134` (`"042026"`)
- `src/components/clients/SearchBar.tsx:14,109`, `src/components/portal/OwnerPhotoResendModal.tsx:306`, `src/components/recon/{DecisionButtons.tsx:59,ReconResultsTable.tsx:152}`, `src/components/review/{ApproveBar.tsx:341,EditableField.tsx:180,LineItemsEditor.tsx:377-741}`

*(Found **0** instances of `Lorem`, `FIXME`, or `"demo only"` in `src/`.)*

---

## Task 4 — Hardcoded Product Names Outside `src/config/site.ts`

Central brand config lives in `src/config/site.ts:28-32` (`name: "GST Saathi"`, `support@gstsaathi.in`, `https://gstsaathi.in`). Every occurrence outside `src/config/site.ts` in `src/` is listed below:

### 4.1 Non-Test Source Files (`9` occurrences)

| File & Line | Hardcoded Value |
| :--- | :--- |
| `src/app/(app)/app/admin/rules/page.tsx:13` | `title: 'Statutory Rules & Tariffs \| GST Saathi Platform Admin'` |
| `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:25` | ``title: `Review Bill ${docId.slice(0, 8)} – GST Saathi` `` |
| `src/app/(app)/app/clients/[id]/gstr2b/page.tsx:11` | `title: 'GSTR-2B & IMS Ledger \| GST Saathi'` |
| `src/app/(app)/app/clients/[id]/reconciliation/page.tsx:13` | `title: 'Inward Reconciliation & IMS Suggestions \| GST Saathi'` |
| `src/app/(auth)/forgot-password/actions.ts:13` | `const DEFAULT_SITE_ORIGIN = 'https://gstsaathi.in';` |
| `src/lib/auth/dev-mock.ts:294` | `email: 'ca.demo@gstsaathi.in',` |
| `src/lib/auth/messages.ts:127` | `welcome: 'You have been invited to collaborate on GST Saathi.',` |
| `src/lib/clients/messages.ts:3` | `* for client business management in GST Saathi.` *(JSDoc comment)* |
| `src/lib/clients/messages.ts:194` | `whatsAppText: 'Namaste! Here is your secure GST Saathi link to share bills with your CA:',` |
| `src/lib/domain/index.ts:2` | `* GST Saathi Domain Models` *(JSDoc comment)* |

*(10 lines across 9 files; 8 runtime strings + 2 comments.)*

### 4.2 Test Files (`11` occurrences — informational)

- `src/app/(auth)/__tests__/auth-actions.test.ts:22,31,142,143,169,202,211,219,222,226` (`gstsaathi.in` / `app.gstsaathi.in`)
- `src/lib/auth/__tests__/dev-mock.test.ts:207` (`ca.demo@gstsaathi.in`)

---

## Task 5 — Hex Colours (`#[0-9a-fA-F]{3,8}`) in `src/app/` and `src/components/`

Every hex colour match across `src/app/` and `src/components/` (`*.ts`, `*.tsx`, `*.css`):

| File & Lines | Hex Values | Assessment |
| :--- | :--- | :--- |
| `src/app/globals.css:4-11` | `#FFFFFF`, `#F6F6F4`, `#0B0B0C`, `#55555C`, `#E3E3E0`, `#1D4ED8`, `#1E40AF`, `#FFFFFF` | **VALID** (`@theme` semantic design token definitions) |
| `src/app/globals.css:16-23` | `#FFFFFF`, `#F6F6F4`, `#0B0B0C`, `#55555C`, `#E3E3E0`, `#1D4ED8`, `#1E40AF`, `#FFFFFF` | **VALID** (`:root` semantic design token definitions) |
| `src/app/icon.tsx:20-21` | `backgroundColor: "#0B0B0C"`, `color: "#FFFFFF"` | **ALLOWLISTED** (`ImageResponse` Satori SVG renderer cannot resolve CSS variables; explicitly permit-listed in `scripts/check-tokens.mjs`) |
| All other files in `src/app/` & `src/components/` | *(None)* | **0** hardcoded hex values; **0** `rgb()` / `rgba()` / `hsl()` / `hsla()` values |

---

## Task 6 — `"Coming next"` / `"Coming soon"` Panels & Stubs in UI

1. `src/components/clients/ComingNext.tsx:9-35`: Active UI component rendering a `"Coming next"` pill badge, title, description, and default `scopeNotice`.
2. `src/components/clients/DetailTabs.tsx:310-317`: The **Returns** tab (`activeTab === 'returns'`) renders:
   ```tsx
   <ComingNext
     title="Draft GSTR-1 and GSTR-3B returns"
     description="Review auto-drafted returns, preview tax liabilities and input tax credit, and export JSON for human portal filing."
   />
   ```
3. `src/lib/clients/messages.ts:252-257`: Unused/stale `detailPage.comingNext` message dictionary (`title: 'Coming next'`, `billsDescription`, `gstr2bDescription`, `returnsDescription` — note `DetailTabs.tsx:249` confirms Bills, GSTR-2B, and Reconciliation tabs now link to real workspaces, leaving Returns as the remaining stub).

---

## Task 7 — Dead Links Check (`href=`, `router.push`, `redirect`)

### 7.1 Actual Route Inventory (`src/app/`)

Verified 21 page routes + 1 API route:
- Public / Legal / Error: `/`, `/privacy`, `/terms`, `/no-access`
- Auth: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`
- Accountant App: `/app`, `/app/admin/rules`, `/app/clients`, `/app/clients/new`, `/app/clients/[id]`, `/app/clients/[id]/edit`, `/app/clients/[id]/bills`, `/app/clients/[id]/bills/[docId]`, `/app/clients/[id]/gstr2b`, `/app/clients/[id]/reconciliation`
- Shop Owner Portal: `/portal`, `/portal/bills`
- API: `/api/extraction/run`

Verified landing/layout section IDs: `#how-it-works` (`HowItWorks.tsx:37`), `#for-accountants` (`Audience.tsx:19`), `#contact` (`FinalCta.tsx:9`), `#main-content` (`page.tsx` / `app/layout.tsx`), `#portal-main` (`portal/layout.tsx`).

### 7.2 UI Link Verification Results

All **167** `href=`, `router.push(...)`, and `redirect(...)` occurrences across `src/app/` and `src/components/` resolve to existing routes, valid in-page anchors, `mailto:`, `https://wa.me/...`, or signed document preview URLs:
- **Dead links in UI:** **0**
- **Unlinked / Orphan Route:** `/app/admin/rules` (`src/app/(app)/app/admin/rules/page.tsx`) has **0** inbound `<Link href=...>` or `router.push(...)` links anywhere in `src/` (only `revalidatePath('/app/admin/rules')` in `src/lib/rules/admin-actions.ts:64,92`) and must be navigated to manually by URL.
- **Note on `/no-access`:** Reached via role-routing redirects (`src/lib/auth/roles.ts`); links back out via sign-out `redirect('/login')`.

### 7.3 Non-Existent Paths Referenced in Documentation

| Doc Reference | Broken Path | Actual Path in Repo |
| :--- | :--- | :--- |
| `README.md:289` | `/api/cron/extract` | `src/app/api/extraction/run/route.ts` (`/api/extraction/run`) |
| `docs/PROMPT_PLAN.md:411,426` | `docs/BENCHMARKS.md` | Does not exist |
| `docs/PROMPT_PLAN.md:425` | `scripts/benchmark-extraction.mjs` | `scripts/eval-extraction.mjs` |
