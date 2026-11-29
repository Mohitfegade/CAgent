# Production Deployment Guide: Supabase Cloud (ap-south-1 Mumbai) & Vercel

This document provides the definitive, production-grade deployment specification and operational runbook for **GST Saathi**. It covers infrastructure provisioning, database migrations, storage bucket configuration with Row-Level Security (RLS), Supabase Auth session hardening, environment variable management, Vercel Next.js 16 project settings, background extraction cron orchestration, and automated verification checklists.

---

## 1. Target Infrastructure Overview

GST Saathi is architected for strict data sovereignty, low-latency execution across Indian commercial centers, and audit-grade financial data integrity. The production deployment targets two primary infrastructure platforms:

```mermaid
flowchart TD
    subgraph Users ["Indian SME Retailers & CA Practices"]
        Browser["Desktop & Mobile Browsers (Light Theme Only)"]
        MobileSnap["Mobile Camera Bill Uploads (/portal/bills)"]
    end

    subgraph Vercel ["Vercel Edge & Serverless Platform"]
        Proxy["Next.js 16 Proxy Layer (src/proxy.ts)"]
        RSC["React Server Components (Node.js 20.x/22.x LTS)"]
        Turbopack["Turbopack Bundler + @tailwindcss/turbopack"]
        CacheComp["Cache Components & Partial Prefetching"]
        CronRoute["Queue Trigger (POST /api/extraction/run)"]
        Proxy --> RSC
        RSC --> CacheComp
    end

    subgraph SupabaseCloud ["Supabase Cloud — AWS ap-south-1 (Mumbai)"]
        PgPooler["PgBouncer Transaction Pooler (:6543)"]
        PgDirect["Direct Postgres 16 Instance (:5432)"]
        AuthSvc["Supabase Auth (Zero Account Enumeration)"]
        StorageSvc["Supabase Storage Engine (Private Buckets)"]
        BucketBills["'bills' Bucket (10 MB, PDF/Images)"]
        BucketVoice["'voice' Bucket (5 MB, Audio Notes)"]
        BucketImports["'imports' Bucket (5 MB, GSTR-2B JSON/CSV)"]
        StorageSvc --> BucketBills
        StorageSvc --> BucketVoice
        StorageSvc --> BucketImports
    end

    subgraph ExternalWorkers ["Optional AI & Vernacular Speech Adapters"]
        GeminiFlash["Google Gemini 2.5 Flash (Bill OCR)"]
        SarvamASR["Sarvam AI Saaras (Hindi/Marathi/English ASR)"]
        BhashiniASR["Bhashini ULCA (Government Language Pipeline)"]
    end

    Browser & MobileSnap -->|HTTPS / TLS 1.3| Proxy
    RSC -->|Cookie Sync / SSR| AuthSvc
    RSC -->|Session Queries / RLS| PgPooler
    CronRoute -->|Service Role / Admin| PgDirect
    CronRoute --> GeminiFlash
    CronRoute --> SarvamASR
    CronRoute --> BhashiniASR
    MobileSnap -->|Direct Upload / Signed URL| StorageSvc
```

### 1.1 Regional Hosting Rationale (`ap-south-1` Mumbai)

All persistence services (database, storage buckets, authentication state) must be deployed in the **AWS `ap-south-1` (Mumbai, India)** region on Supabase Cloud. This satisfies key architectural and compliance requirements:
- **Data Sovereignty & Statutory Compliance**: In compliance with Indian tax data handling best practices and the Digital Personal Data Protection (DPDP) Act, financial ledgers, GSTIN records, purchase invoices, and voice memos remain physically resident within the Republic of India.
- **Round-Trip Latency**: Sub-25ms database latency for Chartered Accountant offices and retail shops across Tier-1, Tier-2, and Tier-3 commercial districts (Mumbai, Pune, Ahmedabad, Bengaluru, Delhi NCR, Chennai).
- **Network Locality to Indian APIs**: High-throughput, low-jitter integration with Indian speech-to-text providers (Sarvam AI in India, Bhashini Digital India infrastructure).

### 1.2 Vercel Next.js 16 Architecture

The front-end and application tier deploys on Vercel utilizing Next.js 16:
- **Proxy Layer (`src/proxy.ts`)**: Next.js 16 native proxy convention executing session cookie refresh via `@supabase/ssr` with dual-write synchronization before route handling.
- **Cache Components & Partial Prefetching**: Enabled via `next.config.ts` (`cacheComponents: true`, `partialPrefetching: true`) to stream instant shells to edge caches while deferring dynamic user ledgers behind `<Suspense>` boundaries.
- **Turbopack Engine**: Production builds powered by Turbopack with `@tailwindcss/turbopack` loader rules for instant stylesheet processing.

---

## 2. Supabase Cloud Configuration (AWS Mumbai `ap-south-1`)

### 2.1 Project Creation

1. Log in to the [Supabase Dashboard](https://supabase.com/dashboard).
2. Click **New Project** and configure:
   - **Name**: `gst-saathi-production`
   - **Database Password**: Generate a cryptographically secure 32+ character password. Store this securely in firm password management.
   - **Region**: **`ap-south-1` (Mumbai, India)** (Mandatory).
   - **Pricing Plan**: Pro or Team (recommended for production connection pooling, compute elasticity, and daily automated backups).
3. Record the following credentials from **Project Settings $\rightarrow$ API & Database**:
   - `Reference ID` (e.g. `abcdefghijklmnopqrst`)
   - `Project URL` (`https://<project-ref>.supabase.co`)
   - `anon public` key
   - `service_role secret` key
   - Direct connection string (`postgres://postgres.<project-ref>:[PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`)
   - Transaction pooler connection string (Port `6543`, `Transaction` mode)

---

## 3. Database Migrations Execution

GST Saathi requires **29 discrete database migrations** executed in strict chronological order. These establish the tenancy foundation, Row-Level Security (RLS) policies, storage bucket configurations, deterministic reconciliation engines, audit trails, and intake associate workflows.

### 3.1 Complete Migration Sequence (29 Migrations)

| # | Migration File | Statutory & Functional Scope |
|---|---|---|
| **01** | `20261101000000_base.sql` | Baseline extensions (`uuid-ossp`, `pgcrypto`), utility functions, and timestamp triggers. |
| **02** | `20261101000010_tenancy.sql` | Multi-tenant core: `firms`, `firm_memberships`, `clients`, `client_access`, and role enums (`admin`, `staff`, `owner`). |
| **03** | `20261101000020_documents.sql` | Document registry, storage bucket initial setup, MIME type checks, and inward bill document metadata. |
| **04** | `20261101000030_purchases.sql` | Inward purchase invoice tables, line items, and tax breakdown (CGST, SGST, IGST, Cess). |
| **05** | `20261101000040_extraction.sql` | Extraction job queue tables, attempts tracking, and field extraction status enums. |
| **06** | `20261101000050_gstr2b.sql` | Counterpart GSTR-2B raw registers, counterpart filing indicators, and supplier return status. |
| **07** | `20261101000060_reconciliation.sql` | 4-pass reconciliation tables, match status enums, and IMS action classifications. |
| **08** | `20261101000070_sales_returns.sql` | Outward sales registers, return periods, draft GSTR-1 and GSTR-3B structures. |
| **09** | `20261101000080_rules.sql` | Deterministic compliance rule definitions, statutory citations (Section 16(2), 16(4), Rule 37A), overrides. |
| **10** | `20261101000090_audit_alerts.sql` | Cryptographic audit trail logging (`sha256(canonicalPayload)`) and system notification alerts. |
| **11** | `20261101000100_invites.sql` | Firm member and client owner invitation tokens, single-use acceptance RPCs, expiry bounds. |
| **12** | `20261101000110_client_support.sql` | Client business profiles, GSTIN metadata, trade names, composition/regular scheme tags. |
| **13** | `20261101000120_uploads.sql` | Direct upload verification, SHA-256 client deduplication indexes, batch upload limits. |
| **14** | `20261101000130_extraction.sql` | Queue lock claiming mechanism (`FOR UPDATE SKIP LOCKED`), error recovery routines. |
| **15** | `20261101000140_security_fixes.sql` | Storage RLS hardening, 10 MB bill limits, magic byte validation, foreign key cascades. |
| **16** | `20261101000150_review.sql` | Optimistic concurrency locking (`version_id`), human-in-the-loop triage RPCs. |
| **17** | `20261101000160_rules_import.sql` | Standard statutory rule presets and configuration parameters. |
| **18** | `20261101000170_reconciliation.sql` | Advanced matching scoring, tax amount tolerance boundaries ($\pm ₹1.00$ to $\pm ₹2.00$). |
| **19** | `20261101000175_recon_fixes.sql` | Reconciliation index optimizations and composite unique constraints. |
| **20** | `20261101000176_extraction_fixes.sql` | Extraction queue concurrency fixes and exponential backoff retry counters. |
| **21** | `20261101000177_review_fixes.sql` | Review audit hash verification triggers and statutory rationale logging. |
| **22** | `20261101000178_invite_fixes.sql` | Zero account enumeration on token validation, constant-time token comparison. |
| **23** | `20261101000179_imports_bucket.sql` | Private `imports` storage bucket (5 MB) for GSTR-2B JSON and CSV files with RLS. |
| **24** | `20261101000180_packa_step4_fixes.sql` | Schema parity fixes, table constraints, foreign key referential integrity. |
| **25** | `20261101000181_cases.sql` | Vendor dispute case management, tracking life cycle, vernacular reminder linkages. |
| **26** | `20261101000190_exports_sales.sql` | Statutory export artifact registry (GSTR-1 JSON, Excel dumps) with SHA-256 validation. |
| **27** | `20261101000200_cockpit.sql` | High-performance `firm_overview` RPC (`SECURITY DEFINER`) and empirical time trial tracking. |
| **28** | `20261101000210_intake.sql` | Intake associate role (`'intake'`), private `voice` bucket (5 MB), multilingual audio RLS. |
| **29** | `20261101000220_benchmark.sql` | Empirical benchmark run registry and synthetic performance evaluation RPCs. |

### 3.2 Migration Execution Methods

Execute migrations using either the Supabase CLI (Method A, recommended) or direct connection string (Method B).

#### Method A: Supabase CLI Linked Push (Recommended)

```bash
# 1. Install or update Supabase CLI
npm install -g supabase

# 2. Authenticate CLI with Supabase Cloud
supabase login

# 3. Link local repository to cloud project
supabase link --project-ref <YOUR_PROJECT_REF>

# 4. Push all unapplied migrations in chronological order
supabase db push
```

#### Method B: Direct Migration Up via Connection String

```bash
# Export the pooled or direct database URL
export SUPABASE_DB_URL="postgres://postgres.<YOUR_PROJECT_REF>:<DB_PASSWORD>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"

# Execute migrations directly
supabase migration up --db-url "$SUPABASE_DB_URL"
```

### 3.3 Post-Migration Schema Verification

Run the following SQL query via the Supabase SQL Editor or `psql` to verify that all 29 migrations applied cleanly:

```sql
SELECT 
  version, 
  name, 
  inserted_at 
FROM supabase_migrations.schema_migrations 
ORDER BY version ASC;
```

Expected result: Exactly **29 rows**, starting with `20261101000000` and culminating in `20261101000220`.

---

## 4. Storage Buckets and Row-Level Security (RLS) Policies

GST Saathi utilizes three distinct **private** Supabase storage buckets. Public access is strictly disabled on all buckets. Storage objects inherit firm and client multi-tenant isolation via PostgreSQL RLS policies on `storage.objects`.

### 4.1 Bucket Specifications

| Bucket ID | Access | Size Limit | Permitted MIME Types | Storage Path Hierarchy |
|---|---|---|---|---|
| **`bills`** (or `documents`) | **Private** | **10 MB** (`10485760` bytes) | `application/pdf`, `image/jpeg`, `image/png`, `image/webp` | `<firm_id>/<client_id>/<sha256>.<ext>` |
| **`voice`** | **Private** | **5 MB** (`5242880` bytes) | `audio/webm`, `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/wav`, `audio/x-wav` | `firms/<firm_id>/clients/<client_id>/<doc_id>/<audio_id>.<ext>` |
| **`imports`** | **Private** | **5 MB** (`5242880` bytes) | `application/json`, `text/csv`, `application/vnd.ms-excel`, `text/plain` | `<firm_id>/<client_id>/imports/<file_name>` |

### 4.2 Storage Bucket & RLS Provisioning Script

Run the following idempotent SQL script in the Supabase SQL Editor if provisioning or auditing storage configurations manually:

```sql
-- ============================================================================
-- 1. Create / Update Storage Buckets
-- ============================================================================

-- 'bills' bucket (Inward purchase receipts, photos, PDFs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bills',
  'bills',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[];

-- 'documents' bucket (Canonical alias referenced across document registry)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documents',
  'documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[];

-- 'voice' bucket (Vernacular voice notes accompanying bill intake)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'voice',
  'voice',
  false,
  5242880,
  ARRAY['audio/webm', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['audio/webm', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav']::text[];

-- 'imports' bucket (Raw GSTR-2B JSON and CSV import dumps)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'imports',
  'imports',
  false,
  5242880,
  ARRAY['application/json', 'text/csv', 'application/vnd.ms-excel', 'text/plain']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['application/json', 'text/csv', 'application/vnd.ms-excel', 'text/plain']::text[];

-- ============================================================================
-- 2. Storage RLS Policies: Bills & Documents
-- ============================================================================

DROP POLICY IF EXISTS "bills_storage_select" ON storage.objects;
CREATE POLICY "bills_storage_select"
  ON storage.objects
  FOR SELECT
  USING (
    (bucket_id = 'bills' OR bucket_id = 'documents')
    AND (
      public.is_platform_admin()
      OR (
        name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/'
        AND (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          OR (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            AND EXISTS (
              SELECT 1 FROM public.clients c
              WHERE c.id = (storage.foldername(name))[2]::uuid
                AND c.firm_id = (storage.foldername(name))[1]::uuid
                AND c.deleted_at IS NULL
            )
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "bills_storage_insert" ON storage.objects;
CREATE POLICY "bills_storage_insert"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    (bucket_id = 'bills' OR bucket_id = 'documents')
    AND (
      public.is_platform_admin()
      OR (
        name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/'
        AND (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          OR (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            AND EXISTS (
              SELECT 1 FROM public.clients c
              WHERE c.id = (storage.foldername(name))[2]::uuid
                AND c.firm_id = (storage.foldername(name))[1]::uuid
                AND c.deleted_at IS NULL
            )
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "bills_storage_delete" ON storage.objects;
CREATE POLICY "bills_storage_delete"
  ON storage.objects
  FOR DELETE
  USING (
    (bucket_id = 'bills' OR bucket_id = 'documents')
    AND (
      public.is_platform_admin()
      OR (
        name ~ '^[0-9a-fA-F-]{36}/'
        AND public.is_firm_admin((storage.foldername(name))[1]::uuid)
      )
    )
  );

-- ============================================================================
-- 3. Storage RLS Policies: Voice Bucket
-- ============================================================================

DROP POLICY IF EXISTS "voice_storage_select" ON storage.objects;
CREATE POLICY "voice_storage_select"
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'voice'
    AND (
      public.is_platform_admin()
      OR public.is_firm_member((storage.foldername(name))[2]::uuid)
      OR (storage.foldername(name))[4]::uuid IN (
        SELECT client_id FROM public.client_access WHERE user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "voice_storage_insert" ON storage.objects;
CREATE POLICY "voice_storage_insert"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'voice'
    AND (
      public.is_platform_admin()
      OR public.is_firm_member((storage.foldername(name))[2]::uuid)
      OR (storage.foldername(name))[4]::uuid IN (
        SELECT client_id FROM public.client_access WHERE user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "voice_storage_delete" ON storage.objects;
CREATE POLICY "voice_storage_delete"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'voice'
    AND (
      public.is_platform_admin()
      OR public.is_firm_admin((storage.foldername(name))[2]::uuid)
    )
  );
```

---

## 5. Supabase Auth Configuration

Proper authentication configuration prevents token leakage, avoids account enumeration vulnerabilities, and ensures seamless redirection between CA firm staff (`/app`), intake operators (`/app/intake`), and retail shop owners (`/portal`).

### 5.1 URL Configuration

In the Supabase Dashboard, navigate to **Authentication $\rightarrow$ URL Configuration**:

- **Site URL**:
  ```
  https://app.gstsaathi.in
  ```
  *(Or your verified client custom domain, e.g., `https://gstsaathi.in`)*

- **Redirect URLs** (Add all entries explicitly):
  ```
  https://app.gstsaathi.in/auth/callback
  https://app.gstsaathi.in/portal
  https://app.gstsaathi.in/portal/**
  https://app.gstsaathi.in/app
  https://app.gstsaathi.in/app/**
  https://app.gstsaathi.in/login
  http://localhost:3000/**
  ```

> [!IMPORTANT]
> The wildcards (`/portal/**`, `/app/**`) allow deep-link redirection following authenticated session refresh while preventing open redirect attacks to untrusted external domains.

### 5.2 Zero Account Enumeration Hardening

In the Supabase Dashboard, navigate to **Authentication $\rightarrow$ Providers $\rightarrow$ Email** and **Security**:

1. **Prevent User Enumeration**:
   - Toggle **`Prevent user enumeration`** to **`ON`**.
   - This ensures Supabase returns identical responses for password resets, signups, and OTP requests regardless of whether the email exists in `auth.users`.
2. **User Registration / Signup**:
   - For private firm deployments: Toggle **`Enable Email Signup`** to **`OFF`** if new accounts should only be provisioned via Accountant firm invites (`/invite/[token]`).
   - If public signups are permitted: Ensure `src/app/(auth)/signup` calls the atomic `create_firm_with_admin` RPC.
3. **Application-Level Enumeration Defense**:
   - OTP requests (`sendLoginOtp`) explicitly pass `{ shouldCreateUser: false }`. Non-existent accounts receive the identical response: *"If an account exists for this email, a 6-digit code has been sent."*
   - Password reset (`/forgot-password`) returns the identical neutral confirmation without leaking account existence.

### 5.3 Email Templates

Under **Authentication $\rightarrow$ Email Templates**, configure the standard transactional templates:

#### Magic Link / Email OTP Template

```html
<h2>GST Saathi Login Verification</h2>
<p>Your one-time login verification code is:</p>
<p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #166534;">{{ .Token }}</p>
<p>This code will expire in 10 minutes. If you did not request this login, please ignore this email.</p>
<p>— GST Saathi Team</p>
```

#### Reset Password Template

```html
<h2>Reset Your GST Saathi Password</h2>
<p>Click the link below to securely reset your password:</p>
<p><a href="{{ .ConfirmationURL }}">Reset Password</a></p>
<p>This link is valid for 1 hour. If you did not request a password reset, no action is needed.</p>
```

---

## 6. Environment Variables Reference

All production secrets and public configurations must be provisioned in the Vercel Dashboard under **Project Settings $\rightarrow$ Environment Variables**.

> [!CAUTION]
> **Zero Live Values in Documentation**: Never record actual production keys, JWT secrets, database passwords, or API tokens in version control or documentation. The table below lists variable names and formats only.

### 6.1 Production Environment Variables Matrix

| Variable Name | Target Scope | Classification | Required? | Purpose & Format Description |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview | Public | **Required** | Canonical Supabase project endpoint.<br>Format: `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production, Preview | Public | **Required** | Supabase anonymous JWT key for client-side queries subject to RLS.<br>Format: `eyJhbGci...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Production, Preview | **Secret (Server-Only)** | **Required** | Secret administrative key for background workers, migration scripts, and cron routes. Bypasses RLS. Never prefixed with `NEXT_PUBLIC_`. |
| `SUPABASE_DB_URL` | Production (Vercel / CLI) | **Secret (Server-Only)** | **Required** | Direct or connection-pooler PostgreSQL connection URI.<br>Format: `postgres://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require` |
| `NEXT_PUBLIC_SITE_URL` | Production | Public | **Required** | Fully qualified production site URL.<br>Value: `https://app.gstsaathi.in` |
| `NEXT_PUBLIC_DEMO_MODE` | Production | Public | **Required** | **Must be strictly set to `false` in production.** Prevents activation of mock seeds or simulated client fixtures. |
| `CRON_SECRET` | Production | **Secret (Server-Only)** | **Required** | Cryptographically secure 256-bit random string for securing `/api/extraction/run` cron trigger. |
| `NODE_ENV` | Production | System | **Required** | Set to `production` by Vercel deployment runtime. |
| `EXTRACTION_PROVIDER` | Production | Server | Optional | Default: `mock`. Set to `gemini` for live OCR extraction. |
| `EXTRACTION_MODEL` | Production | Server | Optional | Extraction model identifier (e.g., `gemini-2.5-flash`). |
| `EXTRACTION_DAILY_CAP` | Production | Server | Optional | Maximum bills processed per 24-hour cycle (default: `300`). |
| `EXTRACTION_CONCURRENCY` | Production | Server | Optional | Maximum concurrent OCR processing threads (default: `3`). |
| `GEMINI_API_KEY` | Production | **Secret (Server-Only)** | Optional | Google AI API key for document field extraction. |
| `SARVAM_API_KEY` | Production | **Secret (Server-Only)** | Optional | Sarvam AI API key for Hindi, Marathi, and English vernacular speech-to-text. |
| `BHASHINI_API_KEY` | Production | **Secret (Server-Only)** | Optional | Government of India Bhashini ULCA pipeline API key. |
| `BHASHINI_USER_ID` | Production | **Secret (Server-Only)** | Optional | Bhashini ULCA User ID. |

### 6.2 Service-Role Isolation (`import 'server-only'`)

The `SUPABASE_SERVICE_ROLE_KEY` possesses administrative bypass power over Row-Level Security. In `src/lib/supabase/admin.ts`, isolation is enforced at compilation time via `import 'server-only'`. If any developer inadvertently imports this client into browser code, Next.js aborts compilation immediately:

```
Module not found: Can't resolve 'server-only' in client code
```

---

## 7. Vercel Project Settings

Configure the production project on Vercel to support Next.js 16 dynamic streaming, Turbopack, and cache components.

### 7.1 General Settings

1. In the Vercel Dashboard, select **Add New $\rightarrow$ Project**.
2. Import the Git repository (`GST-Sathi-main`).
3. Configure **Project Settings**:
   - **Framework Preset**: `Next.js`
   - **Root Directory**:
     - If the repository root contains `package.json`: Enter `.`
     - If deploying from a monorepo container with nested folder: Enter `GST-Sathi-main`
   - **Node.js Version**: **`20.x`** or **`22.x`** (LTS). Next.js 16 requires Node.js $\ge 20.9.0$.

### 7.2 Build and Output Settings

- **Build Command**: `npm run build`
- **Output Directory**: `.next`
- **Install Command**: `npm install`
- **Development Command**: `npm run dev`

### 7.3 Turbopack & Cache Components Verification

In `next.config.ts`, verify that Cache Components, Partial Prefetching, and Turbopack Tailwind loaders are declared:

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

---

## 8. Scheduled Background Cron & Extraction Queue

GST Saathi features an automated extraction worker that claims uploaded bills from `public.documents`, executes OCR normalization, and transitions documents from `queued` to `needs_review` or `draft`.

### 8.1 Extraction Worker Route Specification

- **Endpoint**: `POST /api/extraction/run`
- **Authentication**: Secured via `CRON_SECRET` using timing-safe comparison (`crypto.timingSafeEqual`).
- **Accepted Headers**:
  - `Authorization: Bearer <CRON_SECRET>` OR
  - `x-cron-secret: <CRON_SECRET>`
- **Behavior**:
  - Claims pending documents using PostgreSQL `FOR UPDATE SKIP LOCKED`.
  - Normalizes supplier GSTINs, dates, line items, and tax amounts.
  - Automatically respects `EXTRACTION_CONCURRENCY` (default: 3) and `EXTRACTION_DAILY_CAP` (default: 300).

### 8.2 Vercel Cron Configuration (`vercel.json`)

Vercel Cron triggers scheduled background invocations. Place `vercel.json` in the project root:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "crons": [
    {
      "path": "/api/extraction/run",
      "schedule": "*/5 * * * *"
    }
  ]
}
```

> [!NOTE]
> Vercel Cron dispatches HTTP `GET` requests to configured cron paths. Because `/api/extraction/run` is implemented as an idempotent `POST` endpoint to prevent accidental browser prefetching, production architectures have two standardized triggering approaches:
>
> 1. **Lightweight GET Bridge**: Configure `src/app/api/cron/extraction/route.ts` accepting `GET`, verifying Vercel's `CRON_SECRET` authorization header, and invoking `runExtractionBatch()`.
> 2. **External Scheduled Runner (Recommended)**: Use a lightweight cron runner (e.g., GitHub Actions, Supabase `pg_cron` with `pg_net`, or AWS EventBridge) to dispatch `POST /api/extraction/run` with `x-cron-secret: <CRON_SECRET>` every 5 minutes.

#### Example External GitHub Action Workflow (`.github/workflows/extraction-cron.yml`)

```yaml
name: Extraction Queue Trigger
on:
  schedule:
    - cron: '*/5 * * * *' # Every 5 minutes
  workflow_dispatch:

jobs:
  trigger-extraction:
    runs-on: ubuntu-latest
    steps:
      - name: Dispatch Extraction Worker Batch
        run: |
          curl -s -S -X POST "https://app.gstsaathi.in/api/extraction/run" \
            -H "Content-Type: application/json" \
            -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}" \
            --fail-with-body
```

---

## 9. Verification Checklist & Exact Run Commands

Execute this post-deployment verification runbook immediately following production deployment to confirm system health, RLS boundaries, and end-to-end functionality.

### 9.1 Verification Test Matrix

```
+----+--------------------------------+--------------------------------------+---------------+
| #  | Verification Step              | Command / Action                     | Target Status |
+----+--------------------------------+--------------------------------------+---------------+
| 1  | Database Connection & Schemas  | psql query schema_migrations         | 29 Migrations |
| 2  | Storage Bucket Verification    | Query storage.buckets metadata       | 3 Buckets     |
| 3  | Storage RLS Enforcement        | Unauthorized curl upload test        | HTTP 400/403  |
| 4  | Auth Redirects (Unauth /app)   | curl -I https://app.gstsaathi.in/app | HTTP 307      |
| 5  | Auth Redirects (Unauth /portal)| curl -I .../portal                   | HTTP 307      |
| 6  | Zero Account Enumeration Check | OTP request to fake email            | Identical Msg |
| 7  | Extraction Cron Auth Gate      | curl POST without CRON_SECRET        | HTTP 401      |
| 8  | Extraction Cron Execution      | curl POST with Bearer CRON_SECRET    | HTTP 200      |
| 9  | Production Web Shell Rendering | curl -I https://app.gstsaathi.in/    | HTTP 200      |
| 10 | Security Headers Audit         | curl headers inspection              | Strict CSP    |
+----+--------------------------------+--------------------------------------+---------------+
```

### 9.2 Exact Run Commands

#### Step 1: Database Migration Status & Count Check

```bash
# Verify all 29 migrations are recorded in PostgreSQL
psql "$SUPABASE_DB_URL" -c "SELECT COUNT(*) as migration_count FROM supabase_migrations.schema_migrations;"

# Expected Output:
#  migration_count 
# -----------------
#               29
```

#### Step 2: Storage Bucket Existence & Privacy Check

```bash
# Verify storage buckets are private and have exact byte limits
psql "$SUPABASE_DB_URL" -c "SELECT id, name, public, file_size_limit FROM storage.buckets WHERE id IN ('bills', 'documents', 'voice', 'imports');"

# Expected Output:
#     id     |   name    | public | file_size_limit 
# -----------+-----------+--------+-----------------
#  bills     | bills     | f      |        10485760
#  documents | documents | f      |        10485760
#  voice     | voice     | f      |         5242880
#  imports   | imports   | f      |         5242880
```

#### Step 3: Unauthenticated Route Protection (307 Redirects)

```bash
# Verify unauthenticated request to /app redirects to /login?next=%2Fapp
curl -s -I "https://app.gstsaathi.in/app" | grep -E "HTTP/|location:"

# Expected Output:
# HTTP/2 307
# location: /login?next=%2Fapp

# Verify unauthenticated request to /portal redirects to /login?next=%2Fportal
curl -s -I "https://app.gstsaathi.in/portal" | grep -E "HTTP/|location:"

# Expected Output:
# HTTP/2 307
# location: /login?next=%2Fportal
```

#### Step 4: Extraction Queue Worker Security Verification

```bash
# 1. Negative Test: Call without secret (Must return 401 Unauthorized)
curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://app.gstsaathi.in/api/extraction/run"

# Expected Output:
# 401

# 2. Positive Test: Call with valid CRON_SECRET (Must return 200 OK)
curl -s -X POST "https://app.gstsaathi.in/api/extraction/run" \
  -H "Authorization: Bearer YOUR_ACTUAL_CRON_SECRET" \
  -H "Content-Type: application/json"

# Expected Output:
# {"processed":0,"succeeded":0,"failed":0,"results":[]}
```

#### Step 5: Production Health Check & Web Shell Latency

```bash
# Check production root landing page latency and status
curl -s -w "\nHTTP Status: %{http_code}\nTotal Time: %{time_total}s\n" -o /dev/null "https://app.gstsaathi.in"

# Expected Output:
# HTTP Status: 200
# Total Time: <0.500s
```

---

## 10. Operational Runbook & Statutory Guardrails

### 10.1 Key Rotation Protocol

- **Anon Key**: Can be regenerated in Supabase Settings $\rightarrow$ API without downtime; update `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel and redeploy.
- **Service-Role Key**: Regenerating revokes immediate access for active background runners. Update `SUPABASE_SERVICE_ROLE_KEY` in Vercel environment variables before initiating rotation in Supabase.
- **`CRON_SECRET`**: Generate a new 32-byte hex token (`openssl rand -hex 32`), update both Vercel and your external cron scheduler, then redeploy.

### 10.2 Statutory Invariants & Wording Guardrails

Every operator and developer deploying updates to GST Saathi must maintain the statutory rules mandated by Indian tax law:
1. **IMS Decision Rule**:
   - Inward invoices with no action are treated as accepted when GSTR-2B is generated on the 14th of each month.
   - *Never state that "IMS is mandatory since April 2026".*
2. **Statutory Interest Citations**:
   - Always state *"Interest under Section 50"*.
   - *Never hardcode a fixed interest percentage (e.g. do not say "18% interest per annum").*
3. **Statutory Provisions**:
   - Explicitly cite Section 16(2) for four conditions of credit availment, Section 16(4) for annual filing deadlines, Rule 36(4) for GSTR-2B credit restrictions, and Rule 37A for ITC reversal on supplier default.
4. **Human-in-the-Loop Rule**:
   - GST Saathi drafts returns and export files (JSON/Excel). The platform does **not** auto-file returns with the government portal; statutory submission is executed by the human accountant on `gst.gov.in`.
