# GST Saathi — Route & Discoverability Audit

Generated before implementing the workflow-grouped navigation, global search (`Ctrl/Cmd+K`), and central Feature Registry (`src/lib/nav/registry.ts`).

## 1. Accountant Workspace (`/app/**`) Routes

| Route | Allowed Roles | Before: Linked in Global Nav? | Before: Click Depth from `/app` | Classification | After: Workflow Group & Nav |
|---|---|---|---|---|---|
| `/app` | `admin`, `staff` | Yes (Home) | 0 | Primary entry | `Overview` → Cockpit Home |
| `/app/features` *(new)* | `admin`, `staff`, `intake` | N/A | N/A | Directory / Demo map | `Overview` → All Features |
| `/app/clients` | `admin`, `staff` | Yes (Clients) | 1 | Core list | `Overview` → Clients |
| `/app/clients/new` | `admin`, `staff` | No (button on `/app` & `/app/clients`) | 1–2 | Quick action | `Collect` → Add Client (Sidebar + `Cmd+K`) |
| `/app/intake` | `admin`, `staff`, `intake` | **ORPHAN** (not in global nav) | Unreachable for CA | Orphan | `Collect` → Intake Queue |
| `/app/clients/[id]` | `admin`, `staff` | No (via Clients table) | 2 | Client hub | `Overview` → Client Workspace |
| `/app/clients/[id]/edit` | `admin`, `staff` | No (ClientHeader button) | **3** | Deep | `Overview` → Client Settings (registered via Client Workspace) |
| `/app/clients/[id]/bills` | `admin`, `staff` | No (Client tab) | 3 | Deep | `Collect` & `Review` → Purchase Bills |
| `/app/clients/[id]/bills/new` | `admin`, `staff` | No (Bills page button) | **4** | **Deep (>3 clicks)** | `Collect` → Upload Bill (Sidebar quick-jump + `Cmd+K`, <=2 clicks) |
| `/app/clients/[id]/bills/[docId]` | `admin`, `staff` | No (Bills list row) | **4** | **Deep (>3 clicks)** | `Review` → Bill OCR Review (linked from Cockpit "Do this next" & Bills) |
| `/app/clients/[id]/sales` | `admin`, `staff` | **ORPHAN / BURIED** (hidden inside Returns tab) | **4** | **Orphan / Deep** | `Collect` → Outward Sales (promoted to `DetailTabs` + Sidebar + `Cmd+K`) |
| `/app/clients/[id]/gstr2b` | `admin`, `staff` | No (Client tab) | 3 | Deep | `Reconcile` → GSTR-2B Import |
| `/app/clients/[id]/reconciliation` | `admin`, `staff` | No (Client tab) | 3 | Deep | `Reconcile` → ITC Reconciliation |
| `/app/clients/[id]/eway` | `admin`, `staff` | No (Client tab + Cockpit alert) | 1–3 | Module sub-route | `Prepare` → E-Way Bills |
| `/app/clients/[id]/gstr3b` | `admin`, `staff` | No (Client tab + Cockpit alert) | 1–3 | Module sub-route | `Pay & File` → GSTR-3B Pre-File |
| `/app/cases` | `admin`, `staff` | Yes (Cases) | 1 | Global queue | `Follow-up` → Supplier Cases |
| `/app/clients/[id]/cases` | `admin`, `staff` | No (Client tab) | 3 | Deep | `Follow-up` → Client Cases |
| `/app/clients/[id]/cases/[caseId]` | `admin`, `staff` | No (Case row) | **4** | **Deep (>3 clicks)** | `Follow-up` → Case Detail (`Cmd+K` & `/app/cases` <=2 clicks) |
| `/app/calendar` | `admin`, `staff` | **ORPHAN from nav** (only Cockpit button) | 1 | Semi-orphan | `Pay & File` → Filing Calendar |
| `/app/trials` | `admin`, `staff` | **ORPHAN from nav** (only Cockpit button) | 1 | Semi-orphan | `Admin & Tools` → Time Trials |
| `/app/benchmark` | `admin`, `staff` | Yes (Benchmark) | 1 | Diagnostic | `Admin & Tools` → Accuracy Benchmark |
| `/app/admin/rules` | `admin` (`platform_admin`) | Conditional (platform admin only) | 1 | Admin | `Admin & Tools` → Rules & Usage |

## 2. Owner Portal (`/portal/**`) Routes

| Route | Allowed Roles | Before: Linked in PortalNav? | Before: Click Depth from `/portal` | Classification | After: Mobile Bottom Bar & Nav |
|---|---|---|---|---|---|
| `/portal` | `owner` | Yes (Home) | 0 | Primary entry | Bottom Tab / Nav → Home ("Do this next" card) |
| `/portal/bills` | `owner` | Yes (Bills) | 1 | Core owner flow | Bottom Tab 1 & 2 → Upload / My Bills |
| `/portal/tax-summary` | `owner` | Yes (Tax Summary) | 1 | Core owner flow | Bottom Tab 3 → To Pay ("Kitna Tax Bharna Hai") |
| `/portal/eway` | `owner` | Yes (E-Way) | 1 | Core owner flow | Bottom Tab 4 → Transport (E-Way Part B) |

## 3. Auth & Public Routes (Explicitly Registered as `hidden` / System)

- `/` (Landing), `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`, `/no-access`, `/privacy`, `/terms`.
- Registered with `status: 'hidden'` in `src/lib/nav/registry.ts` so the automated `ROUTE-COVERAGE` test enforces 100% coverage across `src/app/**/page.tsx` without cluttering workspace navigation.

## 4. Key Discoverability Findings

1. **Buried / Orphaned Routes:** `/app/clients/[id]/sales` was unreachable from `DetailTabs` and global nav (buried inside `ReturnsTabContent`); `/app/intake`, `/app/calendar`, and `/app/trials` had no persistent sidebar/nav entry.
2. **Deep Routes (>3 clicks):** Bill upload (`/bills/new`), OCR review (`/bills/[docId]`), client settings (`/edit`), and case detail (`/cases/[caseId]`) required 3–4 clicks from `/app` with no global search or "Do this next" deep links.
3. **Unstructured Navigation:** Top bar listed `Home`, `Clients`, `Cases`, `Benchmark` without mirroring the CA's monthly GST lifecycle (**Collect → Review → Reconcile → Prepare → Pay & File → Follow-up**).
4. **Detected Feature Modules on Disk:** E-Way Bill (`/app/clients/[id]/eway`, `/portal/eway`) and GSTR-3B Pre-Filing (`/app/clients/[id]/gstr3b`, `/portal/tax-summary`) are live on disk; TDS calculation libraries (`src/lib/tds/*.ts`) exist without UI pages yet (not registered as live UI routes).
