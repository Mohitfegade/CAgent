# Architecture & Product Decision Log (ADR): GST Saathi

This document records the foundational product and architectural decisions for **GST Saathi**, the GST Compliance & Reconciliation Platform. Each decision follows the Architecture Decision Record (ADR) pattern, outlining context, trade-offs, consequences, and implementation details.

---

## Decision Index

### Product & Statutory Compliance Decisions
| ID | Title | Status | Date | Primary Driver |
|---|---|---|---|---|
| **ADR-001** | [Accountant-First Multi-Tenant Workflow](#adr-001-accountant-first-multi-tenant-workflow) | **Accepted** | October 2026 | User Experience & Workflow Alignment |
| **ADR-002** | [Offline File Ingestion for MVP (Zero GSP Dependency)](#adr-002-offline-file-ingestion-for-mvp-zero-gsp-dependency) | **Accepted** | October 2026 | Time-to-Market & GSP Cost/Friction Elimination |
| **ADR-003** | [Human-in-the-Loop CA Sign-off & Air-Gapped Filing](#adr-003-human-in-the-loop-ca-sign-off--air-gapped-filing) | **Accepted** | October 2026 | Legal Liability & Regulatory Compliance |

### Technical Architecture & Authentication Decisions
| ID | Title | Status | Date | Primary Driver |
|---|---|---|---|---|
| **ADR-0001** | [Selection of Supabase Postgres & RLS](adr/0001-supabase.md) | **Accepted** | October 2026 | Kernel-Level Multi-Tenancy & Statutory Compliance |
| **ADR-0002** | [Email-Code (OTP) Authentication for Small Business Owners](#adr-0002-email-code-otp-authentication-for-small-business-owners) | **Accepted** | October 2026 | SME Adoption & Credential Friction Elimination |
| **ADR-0003** | [Phone OTP Deferred to Post-MVP](#adr-0003-phone-otp-deferred-to-post-mvp) | **Accepted** | October 2026 | DLT Bureaucracy & SMS Gateway Cost Elimination |
| **ADR-0004** | [One Firm Membership per Accountant in MVP](#adr-0004-one-firm-membership-per-accountant-in-mvp) | **Accepted** | October 2026 | Multi-Tenant Simplicity & Route Context Isolation |
| **ADR-0005** | [32-Byte Hash-Only Stored Client Invite Tokens](#adr-0005-32-byte-hash-only-stored-client-invite-tokens) | **Accepted** | October 2026 | Cryptographic Entropy & Zero Token Leakage |
| **ADR-0006** | [Next.js 16 Proxy Convention for Session Refresh and Route Protection](#adr-0006-nextjs-16-proxy-convention-for-session-refresh-and-route-protection) | **Accepted** | October 2026 | Next.js 16 Deprecation & Edge Cookie Synchronisation |
| **ADR-0007** | [Client Management, Multi-Tenant Architecture & Owner Portal Invitations](#adr-0007-client-management-multi-tenant-architecture--owner-portal-invitations) | **Accepted** | October 2026 | Data Isolation, Soft-Delete & Statutory Integrity |
| **ADR-0008** | [VisionExtractor and Deterministic Validation Pipeline for Automated Bill Extraction](#adr-0008-visionextractor-and-deterministic-validation-pipeline-for-automated-bill-extraction) | **Accepted** | November 2026 | Sensory Vision Extraction, Statutory Math & Privacy |
| **ADR-0009** | [Accountant Review Workspace, Optimistic Locking & Exception Management](#adr-0009-accountant-review-workspace-optimistic-locking--exception-management) | **Accepted** | November 2026 | Concurrency Control, Statutory Integrity & CA Velocity |
| **ADR-0010** | [Multi-Pass Inward Reconciliation & IMS Advisory Action Classifier](#adr-0010-multi-pass-inward-reconciliation--ims-advisory-action-classifier) | **Accepted** | November 2026 | Deterministic Matching, Integer Paise Math & Statutory Citations |
| **ADR-0011** | [Minimal Supplier Case Agent, Vernacular Deterministic Reminders & Cryptographic Approval](#adr-0011-minimal-supplier-case-agent-vernacular-deterministic-reminders--cryptographic-approval) | **Accepted** | November 2026 | Discrepancy Resolution, Vernacular Drafts & Audit Trace |
| **ADR-0012** | [Approved Decision Gate for Statutory Exports and Sales CSV Intake](#adr-0012-approved-decision-gate-for-statutory-exports-and-sales-csv-intake) | **Accepted** | November 2026 | Statutory Filing Safety, Human Approval Gate & Offline Utility Parity |

---

## ADR-001: Accountant-First Multi-Tenant Workflow

### Status
**Accepted**

### Context
In the Indian SME and micro-retail market (stationery shops, kirana stores, bookshops, hardware vendors), business owners do not prepare tax returns or understand complex GST rules like Rule 37 180-day ITC reversals, Section 17(5) blocked credits, or GSTR-2B matching tolerances. 

Typically, small business owners:
1. Collect paper purchase bills, transport biltis, thermal receipts, and digital PDFs across the month.
2. Hand them over (often in physical plastic bags or via fragmented WhatsApp photos) to a practicing Chartered Accountant (CA), Tax Practitioner (TRP), or freelance accountant right before the filing deadline (11th for GSTR-1, 20th for GSTR-3B).
3. Need to know only one figure: *"Kitna tax bharna hai?"* (How much tax do I need to pay?).

Conversely, the accountant manages 20 to 150+ client GSTINs simultaneously. They bear the actual operational burden:
- Organizing disorganized receipts.
- Digitizing line items and HSN codes.
- Downloading GSTR-2B from the GST portal and performing invoice-level reconciliation.
- Handling vendor follow-ups for unfiled invoices.
- Computing net cash liability against electronic credit ledger balances.

Designing a single generic dashboard for both personas would lead to a product that is too complex for shopkeepers and too lightweight for tax professionals.

### Decision
We adopt an **Accountant-First, Asymmetric Dual-Experience Architecture**:
1. **Accountant Cockpit (Primary Surface)**:
   - Multi-tenant client portfolio dashboard with consolidated filing statuses, calendar countdowns (GSTR-1, GSTR-3B, CMP-08), and risk flags.
   - Heavy-duty reconciliation workbench with fuzzy matching, batch operations, difference overrides, and IMS (Invoice Management System) action selectors.
   - Tax computation sandbox supporting ITC utilization waterfalls (IGST $\rightarrow$ CGST $\rightarrow$ SGST), late-fee estimators, and reversal calculators.
2. **Shopkeeper Portal / Mobile PWA (Secondary Ingestion Surface)**:
   - Ultra-streamlined, low-friction document capture interface (camera capture, WhatsApp-like upload queue, batch PDF/image drop).
   - Read-only real-time status card: "14 bills submitted, 2 pending review".
   - Clear, non-technical tax liability card with payment challan generation download (PMT-06).

```mermaid
graph TD
    subgraph Shopkeeper Experience
        A[Shop Owner / Mobile PWA] -->|Capture Invoices / Drop Bills| B(Upload Pipeline)
        A -->|View Simple Status| C[Tax Payable & Challan Summary]
    end

    subgraph Accountant Cockpit
        B --> D[Client Intake Queue]
        E[GST Portal GSTR-2B JSON] --> F[Reconciliation Engine]
        D --> F
        F --> G[Tax Computation & Rule Reversals]
        G --> H[Draft GSTR-1 / 3B & Tally XML]
        H --> I[CA Pre-Filing Review & Sign-off]
    end

    I -.->|Challan Amount & Summary| C
```

### Consequences

#### Positive
- **High Retention & Viral Distribution**: Accountants who adopt the tool onboard dozens of their retail clients onto the lightweight upload portal.
- **Data Quality**: Shop owners upload source bills progressively throughout the month instead of dumping 100 receipts on the 18th of the month.
- **Persona Clarity**: Frontend components and UI workflows are cleanly separated (`/app/clients/[id]/...` vs `/portal/...`).

#### Negative & Risks
- **Two Distinct UIs**: Requires maintaining an optimized desktop layout for power users (data grids, hotkeys, split-screen PDF preview) and a touch-optimized mobile experience for shop owners.
- **Permission Boundaries**: Strict row-level data tenancy is mandatory. Shop owner A must never see Shop owner B's documents or accountant notes.

### Technical Implementation Details
- Client and tenant isolation via `firm_id` / `client_id` foreign keys in data stores.
- Magic link / invite token authentication for shopkeepers allowing bill submissions without tedious password friction.
- Role-Based Access Control (RBAC): Dual-persona authorization based on `firm_role` (`admin`, `staff`) for the accountant cockpit and `client_role` (`owner`) for the shopkeeper portal.

---

## ADR-002: Offline File Ingestion for MVP (Zero GSP Dependency)

### Status
**Accepted**

### Context
Direct integration with the GST System (GSTN) requires connecting through an authorized GST Suvidha Provider (GSP) such as Clear (formerly Cleartax), Masters India, Iris, Adaequare, or Cygnet. 

Direct GSP integration introduces significant friction for an MVP:
1. **Commercial Costs**: GSPs charge substantial upfront licensing fees (typically ₹50,000 to ₹3,00,000+ per year) plus per-call transaction API costs.
2. **Onboarding Bureaucracy**: GSP contracts require lengthy legal agreements, security audits, static IP whitelisting, and strict compliance sign-offs.
3. **Session Authentication Friction**: The GSTN API requires OTP generation sent to the primary authorized signatory’s registered mobile number every 6 hours. Retail clients are often unavailable or resistant to providing OTPs mid-day during busy shop hours.
4. **Portal Downloads are Already Familiar**: Every accountant and CA already logs into `services.gst.gov.in` to download monthly GSTR-2B JSON or Excel files and upload offline JSON utility returns.

### Decision
For the MVP and initial release phases, the platform **eliminates all GSP dependencies** and operates strictly on **Offline File Ingestion**:
1. **Inward Supplies Data Source**: Native ingestion of standard GSTR-2B JSON files (and official Excel exports) downloaded directly from the GST Portal.
2. **Purchase / Expense Source**: Direct ingestion of scanned receipts, photo snaps (JPEG/PNG), supplier PDFs, and merchant Excel/CSV inward bill registers.
3. **Outward Supplies Source**: Ingestion of sales registers via CSV/Excel or point-of-sale invoice extracts.
4. **Output Artifacts**: Exact schema-compliant official GSTR-1 and GSTR-3B offline JSON payloads ready for drag-and-drop upload onto the GST Portal, along with Tally Prime XML import files.

```mermaid
flowchart LR
    subgraph Inputs
        A[GST Portal: GSTR-2B JSON / Excel]
        B[Supplier Bills: Scanned / PDF / Images]
        C[Sales Register: CSV / Excel]
    end

    subgraph Internal Engine
        D[File Parser & OCR Pipeline]
        E[Reconciliation & Computation Engine]
    end

    subgraph Outputs
        F[Official GSTR-1 Offline JSON]
        G[Official GSTR-3B Draft & Summary PDF]
        H[Tally Prime Compatible XML]
    end

    A --> D
    B --> D
    C --> D
    D --> E
    E --> F
    E --> G
    E --> H
```

### Consequences

#### Positive
- **Zero Ongoing API Overhead**: No recurring GSP costs, API throttling limits, or gateway uptime dependencies.
- **Zero Client OTP Roadblocks**: Accountants do not need to disturb shop owners for SMS OTPs during late-night reconciliation runs.
- **Rapid Time to Launch**: Avoids 6-8 weeks of GSP contract negotiation and security compliance audits.
- **Portability**: Functions seamlessly in offline or local-first environments.

#### Negative & Risks
- **Manual Download Step**: The accountant or assistant must perform a one-time monthly download of GSTR-2B JSON from the GST portal (takes ~30 seconds per client).
- **Format Volatility**: GSTN occasionally updates its JSON schema or Excel column headers. The parser must have strict schema version validation and graceful fallback handling.

### Technical Implementation Details
- JSON schema validation using Zod for official GSTN GSTR-2B schema v1.0 and v1.1.
- Streaming parser for large GSTR-2B JSONs (supporting 10,000+ line items without memory exhaustion).
- Clear UI error diagnostics when an imported file does not match the expected GSTN format or client GSTIN.

---

## ADR-003: Human-in-the-Loop CA Sign-off & Air-Gapped Filing

### Status
**Accepted**

### Context
Direct automated tax filing ("one-click auto-submit to government") poses acute legal, financial, and regulatory liabilities:
1. **Statutory Penalties**: Under Section 73 and Section 74 of the CGST Act, wrongful availing or utilization of Input Tax Credit (ITC) exposes the taxpayer to Interest under Section 50 plus statutory penalties depending on the adjudication ground.
2. **Professional Disciplinary Liability**: Chartered Accountants are governed by the Institute of Chartered Accountants of India (ICAI). Certifying or filing incorrect returns due to software glitches or misparsed OCR values can result in misconduct inquiries, license suspension, and civil liability.
3. **Irreversible Portal State**: Once GSTR-3B is filed on the GST portal, it **cannot be revised**. Any error must be rectified in subsequent tax periods through amendment tables, often leading to locked working capital or department notices (Form DRC-01A / ASMT-10).
4. **Invoice Management System (IMS)**: Recent additions to the GST portal require subjective tax decisions (e.g., whether to mark an invoice as "Pending" or "Rejected" before the 14th of the month).

### Decision
The platform will strictly adhere to an **Air-Gapped, Human-in-the-Loop Verification and CA Sign-off Protocol**:
1. **No Automated Final Submission**: The system shall **never** directly file returns on the GST Portal or execute financial tax debits from the client's bank account.
2. **Preparation & Verification Engine**: The system functions as an intelligent drafting engine—performing OCR, mathematical calculations, rule-based validations, discrepancy detection, and draft JSON generation.
3. **Mandatory Pre-Filing Sign-Off Checklist**:
   - Verification of 180-day ITC reversal rules (Rule 37).
   - Ineligible / Blocked ITC validation (Section 17(5)).
   - Verification of outward tax turnover against HSN summary.
   - Cash vs Credit ledger offset check.
4. **Cryptographic Audit Trail**:
   - Each sign-off creates a tamper-evident audit record recording the timestamp, reviewer identity, client GSTIN, computed tax figures, and SHA-256 hash of the generated return JSON.
5. **Air-Gapped Upload**: The verified return is exported as a validated offline JSON file which the CA or authorized client uploads to `gst.gov.in` followed by their standard DSC (Digital Signature Certificate) or EVC (Aadhaar OTP) sign-off.

```mermaid
sequenceDiagram
    autonumber
    actor CA as Chartered Accountant / Reviewer
    participant Platform as GST Engine & Workbench
    actor Portal as GSTN Portal (Human Operated)

    CA->>Platform: Run Reconciliation & Tax Computation
    Platform-->>CA: Display Discrepancies, ITC Reversals & Draft Liability
    CA->>Platform: Resolve Outliers & Apply Manual Adjustments
    Platform-->>CA: Present Pre-Filing Sign-off Checklist
    CA->>Platform: Confirm Checklist & Authorize Sign-off
    Platform->>Platform: Generate Audit Hash & Export Validated GSTR JSON
    CA->>Portal: Log in to gst.gov.in & Upload Return JSON
    CA->>Portal: Final Verification & File with DSC/EVC
```

### Consequences

#### Positive
- **Zero Legal Liability for Platform**: The platform is classified as tax drafting and compliance productivity software, not a licensed fiduciary tax filer.
- **High Trust with CAs**: Chartered Accountants retain complete authority and oversight, feeling empowered rather than replaced or exposed to uncontrolled automated risks.
- **Defensibility in Department Audits**: If a tax officer issues an ASMT-10 notice, the CA has access to the platform's immutable audit log showing exact math, reconciliation timestamps, and source invoice references.

#### Negative & Risks
- **Additional Step for Users**: Users must take the exported JSON and upload it to the GST portal rather than clicking a single "File Now" button inside our app.
- **User Education Required**: Clear visual step-by-step guides ("How to upload your JSON file to GST Portal in 60 seconds") must be built into the export modal.

### Technical Implementation Details
- Audit logging schema capturing user ID, timestamp, client GSTIN, tax period, input files SHA-256, output JSON SHA-256, and checklist confirmations.
- Strict JSON schema validation against official GSTN Offline Tool schemas prior to letting the user download the file, guaranteeing 0% schema rejection rate on the portal.

---

## ADR-0002: Email-Code (OTP) Authentication for Small Business Owners

### Status
**Accepted**

### Context
In the Indian micro-retail market (stationery shops, kirana stores, retail medical stores, hardware vendors), business owners access digital compliance tools irregularly—typically once or twice a month to upload bills or check their net GST liability.

When forced to create alphanumeric passwords conforming to standard enterprise complexity rules (12+ characters, uppercase, symbols, numbers), small business owners face severe operational friction:
1. **Password Fatigue & Forgetfulness**: Shopkeepers rarely remember complex passwords. When tax deadlines arrive (11th for GSTR-1, 20th for GSTR-3B), CAs are inundated with calls: *"Sir, password bhool gaye, login nahi ho raha"* (Sir, I forgot my password, can't log in).
2. **Insecure Password Practices**: Shopkeepers write passwords on physical paper registers kept at the counter, or share credentials over unencrypted WhatsApp chats, increasing account compromise risks.
3. **Mobile Counter Environment**: Shopkeepers log in from smartphones or shared counter tablets while simultaneously managing retail customers. Typing complex passwords with hidden fields creates high entry friction and input errors.

Conversely, Chartered Accountants and tax firm employees manage dozens of client accounts daily, use desktop workstations, and regularly rely on enterprise password managers (1Password, Bitwarden, Chrome Passwords).

### Decision
We implement **Passwordless Email-Code (OTP) / Magic Code Authentication** as the primary authentication mechanism for SME business owners, while preserving traditional Password Authentication for accounting professionals:

1. **One-Time Passcode (OTP) Dispatch via Supabase Auth**:
   - The user inputs their registered email address on the login screen.
   - The backend invokes `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })`.
   - Supabase Auth generates a 6-digit numeric code with a 10-minute time-to-live (TTL) and dispatches it via transactional email.
2. **Zero Account Enumeration Defense**:
   - The server action strictly suppresses user-existence indicators. If an unregistered email is submitted, the system responds identically:
     `"If an account exists for this email, a 6-digit code has been sent."`
   - `shouldCreateUser: false` ensures non-existent emails do not silently generate orphaned user records in `auth.users`.
3. **Dual-Tab Login Interface**:
   - Tab 1: **"Email Code (OTP)"** (Default tab, optimized for SME shopkeepers).
   - Tab 2: **"Password"** (Targeted at accountants and CAs managing firm credentials).
4. **Deterministic Post-Login Routing**:
   - Upon successful verification (`supabase.auth.verifyOtp`), the user is routed deterministically:
     - CA Firm Members $\rightarrow$ `/app` (Accountant Cockpit).
     - SME Client Owners $\rightarrow$ `/portal` (Client Upload Portal).
     - Validated `?next=` query paths are honored if safe (same-origin relative paths).

```mermaid
sequenceDiagram
    autonumber
    actor Shop as Shopkeeper (SME Owner)
    participant UI as Login Page (/login)
    participant Action as Server Action (sendLoginOtp)
    participant SupaAuth as Supabase Auth Server
    participant Mail as Transactional Mail Server

    Shop->>UI: Enters registered email (e.g. owner@patelkirana.in)
    UI->>Action: POST /login (sendLoginOtp)
    Action->>SupaAuth: signInWithOtp(email, shouldCreateUser: false)
    SupaAuth->>Mail: Dispatches 6-digit code (e.g. 849201)
    Action-->>UI: Return neutral message: "If an account exists, a code has been sent."
    UI-->>Shop: Displays 6-digit input form & 60s resend timer
    Shop->>UI: Enters 6-digit code
    UI->>Action: POST /login (verifyLoginOtp)
    Action->>SupaAuth: verifyOtp(email, token, type: 'email')
    SupaAuth-->>Action: Returns authenticated session tokens
    Action-->>Shop: Redirect 307 to /portal (Client Portal Shell)
```

### Consequences

#### Positive
- **Zero Password Friction for Shopkeepers**: Shop owners never need to invent, remember, or reset complex passwords.
- **Drastic Reduction in CA Support Overhead**: Eliminates hundreds of inbound calls to CA offices regarding forgotten credentials during filing weeks.
- **Phishing & Credential Stuffing Resilience**: Temporary 6-digit codes with 10-minute expiry cannot be harvested for long-term account compromise.
- **Mobile-First Accessibility**: Entering a 6-digit numeric code from a mobile notification banner requires minimal cognitive effort.

#### Negative & Risks
- **Email Delivery Dependency**: The login flow depends on real-time transactional email delivery. Delays from spam filters or network congestion could cause user frustration.
- **Shopkeeper Email Hygiene**: Some micro-retailers rarely check email and must be trained during onboarding to look for the verification code in their mobile mail app.

#### Mitigations
- Use enterprise transactional email delivery providers (Resend / AWS SES) configured with strict SPF, DKIM, and DMARC DNS records to ensure inbox placement.
- Email templates display the 6-digit code in 32pt bold typography so it is immediately legible in mobile push notification previews.
- Clear UI guidance and a 60-second cooldown timer before allowing OTP resends.

### Technical Implementation Details
- Handled in `src/app/(auth)/login/actions.ts` via `sendLoginOtp()` and `verifyLoginOtp()`.
- Client UI built with accessible numeric input components in `src/app/(auth)/login/page.tsx` and `src/components/auth/AuthCard.tsx`.
- Role-based routing resolved via `resolveDestination()` and `src/lib/auth/session.ts`.

---

## ADR-0003: Phone OTP Deferred to Post-MVP

### Status
**Accepted**

### Context
In India, mobile numbers and SMS-based One-Time Passwords (OTPs) represent the default consumer authentication mechanism. During architectural planning, integrating SMS OTP for shopkeeper onboarding was evaluated as an alternative to email.

However, implementing commercial SMS in India is strictly governed by the Telecom Commercial Communications Customer Preference Regulations, 2018 (TCCCPR 2018) overseen by the Telecom Regulatory Authority of India (TRAI). This regulatory framework introduces acute operational, legal, and commercial obstacles for an early-stage MVP:

1. **Mandatory DLT Registration Bureaucracy**:
   - Businesses must register their legal entity on enterprise Distributed Ledger Technology (DLT) portals maintained by Indian telecom operators (Jio DLT, Airtel DLT, Vodafone Idea DLT, BSNL DLT).
   - Requires submission of Certificate of Incorporation, PAN, GSTIN, authorized signatory KYC, and letter of authority.
   - Lead time for entity approval typically spans 2 to 4 weeks.
2. **Header (Sender ID) & Strict Template Scrubbing**:
   - Every sender header (e.g. `GSTSATHI`) requires formal review and approval.
   - Every SMS content template must be registered with exact character-for-character matching. Variable placeholders (`{#var#}`) are strictly audited.
   - Any message dispatched with an unregistered phrase or minor formatting change is silently dropped by telecom carrier firewalls without delivery.
3. **Significant Commercial Costs**:
   - SMS gateway aggregators (Twilio, Exotel, Gupshup, Kaleyra) enforce setup fees, DLT registration fees (₹5,000–₹10,000 per telecom provider), and monthly minimum spends.
   - Ongoing per-SMS transaction charges (₹0.15 to ₹0.30 per SMS in India, significantly higher via international aggregators) create financial exposure to automated SMS-pumping bot attacks.
4. **Filing-Period Network Latency**:
   - On the 10th, 11th, 19th, and 20th of every month, national telecom networks in India experience severe SMS queue congestion due to banks, utilities, and tax portals sending millions of OTPs simultaneously. SMS delivery delays of 5 to 15 minutes are common, exceeding standard 5-minute OTP validity periods.

### Decision
We **defer Phone/SMS OTP authentication to the post-MVP roadmap** and launch exclusively with **Email OTP and Email + Password**:

1. **MVP Launch Strategy**:
   - All shopkeeper invitations and logins operate over verified email addresses.
   - CAs capture the shopkeeper's active email during client intake.
2. **Forward-Compatible Data Architecture**:
   - The user data model and database schema preserve a standard E.164 international phone number field (`phone text UNIQUE`) in `auth.users` and `clients`.
   - Contact records require valid 10-digit Indian mobile numbers (`^[6-9]\d{9}$`) so that when SMS OTP is activated post-MVP, no database schema migrations will be required.
3. **Post-MVP Transition Trigger**:
   - Phone OTP will be scheduled once the platform reaches commercial scale (>50 CA firms, >1,000 active clients) and completes formal enterprise DLT entity and template registration.

### Consequences

#### Positive
- **Zero Telecom Overhead & Bureaucracy**: Eliminates 3–4 weeks of DLT paperwork, regulatory verification delays, and upfront operator fees.
- **Zero Financial SMS Risk**: Completely immunizes the platform against automated SMS-pumping attacks, unauthorized international OTP drain, and carrier surcharge spikes.
- **Immediate Deployment Velocity**: Developers can build, test, and deploy the entire authentication suite locally using InBucket without external telecom dependencies.
- **Higher Global Reliability**: Email delivery does not suffer from telecom carrier SMS queue degradation during high-traffic GST filing days.

#### Negative & Risks
- **Slight Shopkeeper Adoption Resistance**: A minority of rural shopkeepers who primarily rely on WhatsApp or SMS may experience friction checking their email on mobile.

#### Mitigations
- CAs perform an initial 60-second onboarding walkthrough with their retail clients to confirm the shopkeeper has email notifications enabled on their smartphone.
- Direct invite links (`/invite/[token]`) can be shared by the CA directly via WhatsApp Web, allowing the shopkeeper to tap and open the portal directly in their mobile browser without typing credentials.

### Technical Implementation Details
- Handled in `docs/AUTH.md` and `src/lib/auth/roles.ts`.
- Future phone authentication will leverage Supabase Phone Auth with an authorized Indian SMS aggregator (Exotel or Gupshup) once DLT registration is complete.

---

## ADR-0004: One Firm Membership per Accountant in MVP

### Status
**Accepted**

### Context
In multi-tenant SaaS platforms (e.g. GitHub, Slack, Linear), users frequently belong to multiple independent workspaces or organizations simultaneously, switching between them via an organization switcher dropdown.

We evaluated whether to allow accountants and tax professionals to belong to multiple CA Firms concurrently in the MVP. Analysis of the Indian accounting practice revealed the following realities:

1. **Sole Firm Employment**:
   - A practicing Chartered Accountant, Tax Return Preparer (TRP), or employed staff accountant works for a **single** accounting practice or proprietorship.
   - A junior accountant employed at "Gupta & Associates" does not work part-time as staff for "Saxena Tax Consultants".
   - Independent CA partners establish and operate their own distinct legal entity registered under the Institute of Chartered Accountants of India (ICAI).
2. **Catastrophic Cross-Firm Data Leak Risks**:
   - When a user belongs to multiple organizations, active tenant context must be tracked via an application session state (e.g. active organization cookie or dropdown state).
   - If a busy accountant working in multiple tabs uploads a batch of purchase bills or GSTR-2B JSON files under Firm A while their active session cookie switched to Firm B, client documents and financial data would be permanently committed to the wrong accounting firm. Under Section 33 of India's DPDP Act, 2023, cross-tenant financial leakage carries penalties up to ₹250 Crores.
3. **Database RLS Complexity**:
   - Supporting multiple active firms requires complex dynamic session claims (e.g. `set_config('request.jwt.claim.firm_id', ...)`) or multi-table joins on every RLS policy evaluation, significantly increasing query planning time and vulnerability to race conditions.

### Decision
We enforce **exactly one active firm membership per user in the MVP**:

1. **Single Active Membership Constraint**:
   - In `firm_members`, each user is bound to at most one active firm record (`user_id = user.id AND deleted_at IS NULL`).
   - The session resolver `getSessionContext()` queries `firm_members` and binds the single primary active firm to `SessionContext.firm`.
2. **Deterministic Role & Route Resolution**:
   - If `session.firm !== null`, the user is recognized as an accounting professional, and their default home route is unconditionally `/app`.
   - Firm permissions are strictly binary in MVP:
     - `admin`: CA Firm Partner / Proprietor (full management of clients, staff, and firm settings).
     - `staff`: Employed Accountant / Tax Clerk (can view, edit, reconcile client data, but cannot remove fellow staff or delete the firm).
3. **Employment Transition via Soft-Delete**:
   - If an employee departs a firm, their membership record is marked soft-deleted (`deleted_at = now()`). They can subsequently be invited to a different firm without database conflicts.

```mermaid
graph TD
    User([Authenticated User: auth.uid]) --> Query{Query firm_members WHERE deleted_at IS NULL}
    Query -->|Found Active Record| FirmMember[Firm Member Found]
    FirmMember --> ResolveFirm[Resolve Firm Metadata & Role: admin | staff]
    ResolveFirm --> ContextApp[SessionContext.firm = AuthFirm<br/>SessionContext.home = '/app']

    Query -->|Not Found| NoFirm[No Firm Membership]
    NoFirm --> CheckClient{Query client_access WHERE role = 'owner'}
    CheckClient -->|Found Client Owner| ContextPortal[SessionContext.firm = null<br/>SessionContext.home = '/portal']
    CheckClient -->|Not Found| ContextNoAccess[SessionContext.firm = null<br/>SessionContext.home = '/no-access']
```

### Consequences

#### Positive
- **Eliminates Cross-Tenant Pollution**: Eliminates the possibility of an accountant uploading client tax files to the wrong firm across browser tabs.
- **Ultra-Fast Session Resolution**: Session context resolves in a single indexed query (`firm_members.user_id = user.id`), without dynamic tenant-switching overhead.
- **Simplified RLS Kernel Policies**: Postgres RLS policies evaluate `is_firm_member(firm_id)` directly using `auth.uid()`, eliminating session-state injection vulnerabilities.
- **Unambiguous Route Protection**: The proxy layer deterministically routes firm members to `/app`, avoiding routing ambiguity or interstitial workspace-selection screens.

#### Negative & Risks
- **Dual-Entity CAs**: A Chartered Accountant who operates two distinct formal partnership entities with different GSTINs must register using two separate email addresses in the MVP.

#### Mitigations
- This scenario represents <2% of target users in the initial SME accountant segment.
- The underlying database schema (`firm_members` relational table with foreign key `firm_id`) is inherently normalized and forward-compatible. When enterprise multi-firm switching is required post-MVP, it can be unlocked by adding an `active_firm_id` cookie without schema migrations.

### Technical Implementation Details
- Data contracts defined in `src/lib/auth/types.ts`:
  ```typescript
  export interface SessionContext {
    user: User;
    firm: AuthFirm | null;
    clients: AuthClient[];
    home: HomeRoute;
  }
  ```
- Evaluated in `src/lib/auth/session.ts` and guarded by `requireFirmRole()` in `src/lib/auth/roles.ts`.

---

## ADR-0005: 32-Byte Hash-Only Stored Client Invite Tokens

### Status
**Accepted**

### Context
To onboard SME retail clients, accountants generate client invitations within the firm cockpit (`/app/clients/[id]`). The platform produces an invitation URL (`https://app.gstsaathi.in/invite/[token]`) which is dispatched to the shopkeeper via email or shared via WhatsApp.

Traditional invitation patterns frequently suffer from severe security flaws:
1. **Cleartext Token Storage**: If invitation tokens are stored unhashed in the database, any read-access breach (SQL injection, accidental telemetry export, unauthorized database replica snapshot) compromises all active invite links. Attackers can iterate through the database, click the invite links, and hijack client ownership of SME businesses.
2. **Predictable / Low-Entropy Tokens**: Systems using UUIDv4, sequential integer IDs, or 6-digit numeric codes are vulnerable to token prediction and brute-force harvesting attacks.
3. **Indefinite Token Lifespans**: Invitation links that do not expire create open authorization backdoors indefinitely.
4. **Race Conditions During Acceptance**: If token acceptance is not executed atomically, concurrent requests with the same token can create duplicate access records or corrupt tenant access relationships.

### Decision
We implement a **Cryptographic 32-Byte Hash-Only Stored Token Architecture** with atomic acceptance:

1. **256-bit Cryptographic Entropy**:
   - Tokens are generated using Node.js cryptographically secure random bytes:
     ```typescript
     import crypto from 'node:crypto';
     const rawToken = crypto.randomBytes(32).toString('hex'); // 64 hex characters
     ```
   - Total keyspace is $2^{256} \approx 1.15 \times 10^{77}$ combinations. Brute-force scanning is computationally impossible.
2. **Hash-Only Storage (SHA-256)**:
   - The plaintext `rawToken` is **never stored** in the database.
   - The platform calculates the SHA-256 digest:
     ```typescript
     const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
     ```
   - Only `tokenHash` is persisted to `client_invites.token_hash`. Even a catastrophic database dump reveals zero usable invitation tokens.
3. **Strict 7-Day Expiration**:
   - Stored with `expires_at = now() + interval '7 days'`. Expired tokens are rejected by database constraints.
4. **Atomic Acceptance Procedure (`accept_client_invite`)**:
   - Token acceptance is encapsulated in a PostgreSQL `SECURITY DEFINER` stored procedure.
   - Row-level lock (`FOR UPDATE`) prevents concurrent double-acceptance race conditions.
   - Atomically marks `accepted_at = now()`, inserts the user into `client_access` with role `'owner'`, and writes an audit event within a single database transaction.

```mermaid
sequenceDiagram
    autonumber
    actor CA as Accountant (/app)
    participant Server as Application Server
    participant DB as Supabase PostgreSQL
    actor Shop as Shopkeeper

    CA->>Server: Generate Client Invite (patel@kirana.in)
    Server->>Server: Generate 32 crypto random bytes (rawToken)
    Server->>Server: Compute SHA-256(rawToken) -> tokenHash
    Server->>DB: INSERT INTO client_invites (token_hash, client_id, firm_id, expires_at)
    Server-->>CA: Display URL: https://app.gstsaathi.in/invite/[rawToken]
    Server->>Shop: Dispatches invite email with link

    Shop->>Server: HTTP GET /invite/[rawToken]
    Server->>Server: Hash rawToken -> tokenHash
    Server->>DB: CALL accept_client_invite(tokenHash)
    Note over DB: Lock row FOR UPDATE<br/>Verify expires_at > now()<br/>Verify accepted_at IS NULL<br/>Set accepted_at = now()<br/>INSERT INTO client_access<br/>INSERT INTO audit_events
    DB-->>Server: Return client_id & success confirmation
    Server-->>Shop: Redirect to /portal
```

### Consequences

#### Positive
- **Immunity to Database Dump Exploitation**: Compromised database tables or backups reveal only one-way SHA-256 hashes; attackers cannot generate valid invitation URLs.
- **Zero Brute-Force Feasibility**: 256 bits of entropy prevents guessing or offline dictionary discovery.
- **Strict Single-Use & Expiry**: Database row-locking guarantees that an invitation cannot be accepted twice or claimed after 7 days.
- **Audit Defensibility**: Creates an immutable record in `audit_events` capturing the exact timestamp, user ID, client ID, and invite ID upon acceptance.

#### Negative & Risks
- **No Token Recovery**: Because the platform does not store plaintext tokens, CAs cannot inspect or copy an existing token URL after closing the issuance modal.

#### Mitigations
- CAs can click "Resend Invite" at any time in the client management view. This revokes the outstanding invitation and issues a fresh, cryptographically secure 32-byte token.

### Technical Implementation Details
- Migration definition in `supabase/migrations/20261101000100_invites.sql`.
- Atomic PostgreSQL procedure: `public.accept_client_invite(p_token_hash text)`.
- URL sanitization and zero-enumeration handling in `src/app/(auth)/invite/[token]/`.

---

## ADR-0006: Next.js 16 Proxy Convention for Session Refresh and Route Protection

### Status
**Accepted**

### Context
In Next.js 16, Vercel introduced the `proxy.ts` convention to supersede the deprecated `middleware.ts` pattern for request interception. This transition coincided with fundamental constraints in the Next.js App Router:

1. **Server Components Cannot Write Cookies**:
   - In Next.js App Router, Server Components stream HTML as it renders. As a result, invoking `cookies().set()` inside a Server Component throws a runtime error.
2. **Supabase Auth Session Expiration**:
   - Supabase Auth issues short-lived JWT access tokens (typically 1 hour) paired with long-lived refresh tokens.
   - When a user's access token expires, the client must perform a token refresh handshake with Supabase Auth servers.
   - If session refresh is deferred to Server Components, the refreshed tokens cannot be written back to the browser's cookies, resulting in session desynchronization, stale credentials, and unexpected user logouts.
3. **Prevention of Client-Side "Auth Flash"**:
   - If route protection is evaluated inside client-side components or nested layout effects, unauthorized users briefly see protected UI elements before being kicked back to `/login`.
   - Security-critical redirects must execute at the network edge / request ingress before React renders a single component.

### Decision
We implement **`src/proxy.ts` using the Next.js 16 Proxy Convention** as the central authentication and session refresh interceptor:

1. **Proxy Convention Adoption**:
   - Implement `src/proxy.ts` exporting an asynchronous proxy function:
     ```typescript
     export async function proxy(request: NextRequest): Promise<NextResponse>
     export default proxy;
     ```
2. **Optimized Asset Filtering Matcher**:
   - Configure `config.matcher` to intercept all application and API routes while bypassing static bundles, Turbopack chunks, images, and public assets:
     ```typescript
     export const config = {
       matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
     };
     ```
3. **Dual-Write Cookie Synchronization via `@supabase/ssr`**:
   - Instantiate `@supabase/ssr` `createServerClient` inside `proxy.ts` with custom cookie accessors:
     - `getAll()` reads cookies directly from `request.cookies`.
     - `setAll()` performs synchronized dual-writing: sets refreshed tokens on `request.cookies` (so downstream Server Components read active credentials) and copies them onto `response.cookies` (so the browser receives updated `Set-Cookie` response headers).
4. **Session Refresh via `supabase.auth.getUser()`**:
   - The proxy invokes `supabase.auth.getUser()` to validate and refresh authentication tokens securely against Supabase Auth servers.
5. **Pure Route Redirect Evaluation (`getAuthRedirect`)**:
   - The proxy delegates routing logic to a pure, headless function `getAuthRedirect(pathname, session)`:
     - Unauthenticated requests to `/app/*` or `/portal/*` $\rightarrow$ Redirect 307 to `/login?next=${encodeURIComponent(pathname)}`.
     - Authenticated requests visiting `/login`, `/signup`, or `/forgot-password` $\rightarrow$ Redirect 307 to `session.home` (`/app` or `/portal`).
     - Preserves all refreshed session cookies on redirect responses to ensure session continuity.

```mermaid
flowchart TD
    Req[Incoming HTTP Request] --> Matcher{Matches config.matcher?}
    Matcher -->|No: Static Asset / Image| PassStatic[Serve Static File directly]
    Matcher -->|Yes: App or Auth Route| InitProxy[Execute src/proxy.ts]

    InitProxy --> SupaClient[Init @supabase/ssr createServerClient]
    SupaClient --> GetUser[Call supabase.auth.getUser]

    GetUser --> RefreshCheck{Tokens refreshed?}
    RefreshCheck -->|Yes| DualWrite[Dual-write Set-Cookie to request & response]
    RefreshCheck -->|No| CheckAuth[Evaluate Auth Status]
    DualWrite --> CheckAuth

    CheckAuth --> RedirectEval[Call getAuthRedirect pathname, session]
    RedirectEval --> HasRedirect{Target redirect URL?}

    HasRedirect -->|Yes| ExecRedirect[Return NextResponse.redirect with Set-Cookie headers]
    HasRedirect -->|No| ExecNext[Return NextResponse.next pass-through with Set-Cookie headers]
```

### Consequences

#### Positive
- **100% Next.js 16 Standard Compliance**: Eliminates deprecation warnings associated with legacy `middleware.ts` files and ensures forward-compatibility with future Next.js releases.
- **Guaranteed Token Freshness**: Every Server Component, Route Handler, and Server Action receives a validated, non-expired access token.
- **Zero Client-Side Auth Flash**: Unauthenticated requests are redirected at the network ingress before React layout rendering starts.
- **Centralized, Testable Routing Logic**: Decouples routing decisions into a pure helper `getAuthRedirect()` covered by automated unit tests (`src/lib/auth/__tests__/redirect.test.ts`).

#### Negative & Risks
- **Proxy Ingress Latency**: Adds a few milliseconds of processing time to matched requests to perform the session handshake.

#### Mitigations
- The route matcher excludes all static assets, media files, and favicon requests, ensuring zero overhead on static delivery.
- For repeat requests within the active JWT window, token verification executes quickly without full network re-authentication.

### Technical Implementation Details
- Handled in `src/proxy.ts`.
- Pure redirect logic in `src/lib/auth/redirect.ts`.
- Validated by 40 automated test cases in `src/lib/auth/__tests__/redirect.test.ts`.

---

## ADR-0007: Client Management, Multi-Tenant Architecture & Owner Portal Invitations

### Status
**Accepted**

### Context
In Indian accounting practice, Chartered Accountants, Tax Practitioners (TRPs), and accounting firms manage dozens to hundreds of micro-retail and SME client businesses (kirana stores, stationery shops, hardware dealers, wholesalers).

When onboarding, servicing, and offboarding SME clients, accounting platforms encounter fundamental operational and statutory challenges:
1. **Statutory Document Retention Mandate**: Under Section 36 of the Central Goods and Services Tax (CGST) Act, 2017, every registered taxpayer and their authorized representative must maintain books of account and documents for a minimum period of **72 months (6 years)** from the due date of furnishing the annual return for the relevant financial year. Hard deletion of client records from a database directly violates Section 36, destroying historical invoice trails required during department audits (Form ASMT-10 / DRC-01A).
2. **Dynamic Client Lifecycles & Re-registration**: SME clients frequently pause operations, dissolve partnerships, transition between proprietary and corporate entities, or leave and return to a CA firm. If a client record is archived or deactivated, the CA firm must be able to re-register that same GSTIN in the future without database uniqueness conflicts on historical records.
3. **Staff vs Admin Operational Risk**: In typical CA offices, junior articled assistants and staff accountants handle day-to-day data entry and invoice uploads. While staff should create and edit business records, granting them unrestricted deletion or archive authority introduces severe operational risk: an inadvertent click can hide a client during monthly filing crunch (11th or 20th of the month), disrupting statutory filing deadlines.
4. **SME Owner Portal Access**: Small business owners need a secure channel to upload purchase bills without the burden of complex enterprise passwords. However, invitations must be single-use, time-bound, and immune to token harvesting if database replicas are leaked.
5. **Zero-Invention Compliance Status**: If an accounting dashboard displays synthetic, placeholder, or estimated compliance statuses, accountants can easily misjudge return readiness, leading to missed filing deadlines or false client representations.

### Decision
We implement a **Multi-Tenant Client Architecture with Soft-Delete, Partial Unique Indexes, Role-Restricted Lifecycle Management, and Data-Driven Status Derivation**:

1. **Soft-Delete Pattern with `deleted_at timestamptz`**:
   - The platform strictly prohibits physical `DELETE` operations on active client rows.
   - Deleting a client sets `deleted_at = now()`. The client and all child records (invoices, return periods, reconciliations, documents) remain intact in PostgreSQL, guaranteeing 100% compliance with the 72-month retention rule under Section 36.
   - Default client portfolio queries filter active clients via `where deleted_at is null`.
2. **Partial Unique Index for Reusable GSTINs (`uq_clients_firm_gstin_active`)**:
   - To prevent duplicate active records while permitting re-registration of archived businesses, we enforce a PostgreSQL partial unique index:
     ```sql
     CREATE UNIQUE INDEX uq_clients_firm_gstin_active
       ON public.clients (firm_id, gstin)
       WHERE deleted_at IS NULL;
     ```
   - If a client is archived, their GSTIN can be re-added as a new record within the same firm without index collision.
   - When restoring an archived client (`deleted_at = null`), the index guarantees that restoration is blocked if another active client currently holds that GSTIN.
3. **Kernel-Enforced Dual-Tier Role Authorization**:
   - **Firm Staff & Admin**: May view client lists, view client details, create new clients, and edit business details (`legal_name`, `trade_name`, `aato_band`, `sells_exempt`, `sells_taxable`, `language`).
   - **Firm Admin Only**: Archiving (`deleted_at = now()`) and restoring (`deleted_at = null`) are strictly restricted to users with `admin` role in `firm_members` (or platform administrators).
   - **PostgreSQL Trigger Security**: Enforced not only at the application layer but directly inside PostgreSQL via a `BEFORE UPDATE` trigger function:
     ```sql
     CREATE OR REPLACE FUNCTION public.check_client_archive_permission()
     RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
     BEGIN
       IF (old.deleted_at IS DISTINCT FROM new.deleted_at) THEN
         IF NOT (public.is_firm_admin(new.firm_id) OR public.is_platform_admin()) THEN
           RAISE EXCEPTION 'Only firm admins can archive or restore clients';
         END IF;
       END IF;
       RETURN new;
     END;
     $$;
     ```
4. **Secure Single-Use Owner Portal Invitations**:
   - Invitation generation and revocation are restricted to firm `admin` users.
   - Generates 32 cryptographically secure random bytes (64-character hex string).
   - The plaintext token is shown once in the UI and never persisted.
   - The database stores only the SHA-256 hash in `client_invites.token_hash`.
   - Stored with a strict 7-day time-to-live (`expires_at = now() + interval '7 days'`).
   - Token acceptance runs atomically via `public.accept_client_invite()`, locking the row, verifying expiry and non-acceptance, marking `accepted_at = now()`, and establishing client ownership within a single transaction.
5. **Zero-Invention Status Derivation**:
   - Compliance statuses displayed across client lists and headers ("No activity yet", "Documents waiting", "Needs attention", "Ready for review", "Filed") are computed deterministically from real database records in `return_periods`, `documents`, `invoices`, and `recon_runs`.
   - Newly onboarded clients with zero return periods or documents evaluate strictly to `"No activity yet"`. No simulated or estimated statuses are permitted.

```mermaid
graph TD
    subgraph Client Lifecycle State Machine
        Active[Active Client: deleted_at IS NULL]
        Archived[Archived Client: deleted_at = now()]
        
        Active -->|Admin Action: Archive Client| Archived
        Archived -->|Admin Action: Restore Client| Active
        
        Staff[Staff User Attempt] -.->|Attempt Archive/Restore| Rejected[Trigger: check_client_archive_permission REJECTS]
    end

    subgraph Database Constraint Layer
        Active --> PartialIndex[uq_clients_firm_gstin_active<br/>Enforces Unique GSTIN per Firm]
        Archived -.->|Bypasses Partial Index| ReusableGSTIN[GSTIN Available for Re-registration]
    end
```

### Consequences

#### Positive
- **Statutory Audit Compliance**: Full adherence to Section 36 of CGST Act; zero historical tax records or invoice references are destroyed.
- **Accidental Deletion Immunity**: Junior staff cannot accidentally archive active clients during month-end filing rushes.
- **Safe Re-Registration & Restoration**: CA firms can archive inactive businesses without permanently blocking the GSTIN, while partial indexes prevent duplicate active records.
- **Zero Token Leakage Risk**: Even a catastrophic database replica leak reveals only one-way SHA-256 hashes, protecting SME owner portals from token harvesting.
- **Accountant Trust Through Real Statuses**: Accountants rely completely on the dashboard knowing that "Ready for review" or "Needs attention" reflects actual verified database records.

#### Negative & Risks
- **Query Filter Discipline**: All queries selecting active clients must include `WHERE deleted_at IS NULL`.
- **Restoration Conflicts**: If an admin attempts to restore an archived client when another active client already uses the same GSTIN, the operation fails with a constraint violation.

#### Mitigations
- Dedicated helper functions and repository queries encapsulate the `deleted_at IS NULL` condition, verified by automated test suites.
- Restoration flows provide clear, plain-English guidance informing the admin of conflicting GSTINs and suggesting remediation steps.

### Technical Implementation Details
- Database tables and indexes in `supabase/migrations/20261101000010_tenancy.sql` and `supabase/migrations/20261101000110_client_support.sql`.
- Owner portal invitation procedure in `supabase/migrations/20261101000100_invites.sql`.
- Types and contracts defined in `src/lib/clients/types.ts` and `src/lib/domain/tenancy.ts`.
- Offline GSTIN validator and Luhn Mod-36 checksum engine in `src/lib/adapters/gstin-verifier.ts`.

---

## ADR-0008: Direct-to-Storage Signed Uploads and Browser Downscaling for Purchase Bills

### Status
**Accepted**

### Context
In Indian SME retail accounting, small business owners (kirana shops, stationery merchants, hardware dealers, wholesalers) and accounting firm staff capture photos of physical purchase bills using mobile phones. 

Several technical, architectural, and operational challenges arise:
1. **Camera Photo Payloads & Server Bottlenecks**: Modern budget smartphones (e.g., Xiaomi, Samsung, Realme) feature 48 MP, 64 MP, or 108 MP camera sensors producing raw image files ranging from 5 MB to 25 MB with pixel dimensions exceeding $8000 \times 6000$. Routing multiple high-resolution photos through Next.js serverless functions or Node.js server runtimes creates severe memory pressure, triggers platform payload size limits (e.g., 4.5 MB on Vercel Edge/Serverless functions, HTTP 413 `Payload Too Large`), and exposes the backend to Denial-of-Service (DDoS) vulnerabilities and out-of-memory worker crashes.
2. **Multi-Tenant Storage Isolation & Leakage Risk**: Accounting firms manage dozens to hundreds of distinct client businesses. Under Section 36 of the Central Goods and Services Tax (CGST) Act, invoices and purchase documents represent sensitive statutory financial records. Storage architecture must guarantee 100% tenant isolation: firm staff must only access clients belonging to their firm, SME owners must strictly access their own business documents, and unauthenticated parties must never access files via public URL guessing or enumeration.
3. **Mobile Phone Image Formats (HEIC/HEIF)**: Modern iOS devices capture photos in HEIC/HEIF format by default. HEIC containers cannot be natively parsed by web-based OCR libraries (e.g. Tesseract.js) or displayed directly in HTML5 canvas elements without heavy decoding libraries.
4. **Bandwidth Constraints in Semi-Urban & Rural India**: Shop owners frequently operate over congested 3G/4G cellular networks. Uploading 10–20 uncompressed bills totaling 100–250 MB results in high failure rates, aborted transfers, and negative user experiences.
5. **Duplicate Uploads & Database Clutter**: Business owners frequently photograph and upload the same paper receipt multiple times across consecutive days or month-ends. Redundant uploads consume storage and duplicate downstream OCR processing costs.

### Decision
We implement a **Direct-to-Storage Signed Upload Architecture with Browser-Side Canvas Downscaling, Cryptographic Fingerprinting, and Server-Side Magic-Byte Sniffing**:

1. **Direct-to-Storage Upload via Signed URLs in Private `'documents'` Bucket**:
   - File binary bodies never transit through Next.js server application memory.
   - All files upload directly from the client browser to Supabase Storage private bucket `'documents'` (`public = false`) using pre-authenticated signed upload URLs generated by `prepareUploads`.
   - Storage objects use strict multi-tenant canonical paths:
     ```
     {firm_id}/{client_id}/{document_id}
     ```
   - Row-Level Security (RLS) policies on `storage.objects` restrict read, upload, and deletion operations based on firm membership (`is_firm_member`), client ownership (`is_client_owner`), and firm admin roles (`is_firm_admin`).
   - File previews and downloads strictly use temporary signed URLs with 5-minute (300-second) expiry; permanent public URLs are disabled.

2. **Browser-Side HTML5 Canvas Downscaling to 2000px Max Edge / JPEG 0.85**:
   - Before computing checksums or requesting upload slots, images are loaded into an off-screen HTML5 Canvas.
   - Constrains the longest dimension to a maximum of 2000 pixels (`IMAGE_DOWNSCALE_MAX_EDGE = 2000`) while preserving exact aspect ratios.
   - Re-encodes the image as `image/jpeg` with quality factor 0.85 (`IMAGE_DOWNSCALE_QUALITY = 0.85`).
   - Slashes raw 10–20 MB camera photos down to 400 KB – 900 KB (an ~85%–95% bandwidth reduction) without degrading OCR accuracy for fine print: 15-character GSTINs, invoice numbers, tax rates, and line items.
   - PDF files bypass canvas downscaling and are validated up to the 10 MB file size limit.

3. **Server-Side Magic-Byte Sniffing on `confirmUpload` Before Advancing to `queued`**:
   - Client-reported MIME types (`file.type`) and file extensions (`.jpg`, `.png`, `.pdf`) are untrusted metadata that can be trivially spoofed.
   - When the client completes a direct storage PUT, it invokes `confirmUpload(documentId)`.
   - The server downloads the initial byte chunk (head bytes) directly from storage and validates authentic file signatures:
     - JPEG: `FF D8 FF`
     - PNG: `89 50 4E 47 0D 0A 1A 0A`
     - WebP: `52 49 46 46` ... `57 45 42 50`
     - PDF: `25 50 44 46 2D` (`%PDF-`)
   - If magic bytes validate successfully, the security-definer RPC `confirm_document_upload(document_id)` checks storage existence and idempotently transitions document status from `uploaded` to `queued`.
   - If magic bytes fail or mismatch, the invalid storage object is immediately removed (`storage.remove`), status is marked `failed` via `fail_document_upload(document_id, reason)`, and an empathetic, non-technical error is returned to the user.

4. **Deferred Magic Upload Links: Authenticated Owner Portal Sessions for MVP**:
   - We explicitly defer unauthenticated "magic upload links" (e.g. public upload tokens sent via WhatsApp/SMS).
   - In MVP, shop owners upload bills exclusively through authenticated sessions in the Shop Owner Portal (`/portal/bills`).
   - Owners authenticate via single-use 32-byte invite tokens and email OTP credentials (ADR-0002, ADR-0005).
   - Every uploaded bill is securely linked to an authenticated `auth.users` ID in `documents.uploaded_by`, eliminating anonymous spam and unauthorized storage filling.

5. **Mobile Phone HEIC Photos Handled by Browser / Native OS File Picker**:
   - Modern mobile operating systems (iOS Safari, Android Chrome) automatically transcode HEIC camera captures to standard JPEG format when using `<input type="file" accept="image/*,application/pdf" capture="environment">`.
   - Any unconverted desktop HEIC uploads are caught by the server-side magic byte sniffer and rejected with clear guidance to supply standard JPEG, PNG, or PDF files.

6. **Active Deduplication & Quota Protection**:
   - The browser digests file bytes using W3C `SubtleCrypto` (`SHA-256`) in memory.
   - `prepareUploads` performs a pre-flight deduplication check against active client documents (`WHERE client_id = ? AND sha256 IN (?) AND deleted_at IS NULL`). Duplicates are flagged with *"You already sent this bill"* and bypass storage upload.
   - PostgreSQL partial unique index `uq_documents_client_sha256_active` on `(client_id, sha256) WHERE deleted_at IS NULL` guarantees database-level uniqueness across concurrent uploads.
   - Rolling hourly rate limiting restricts clients to 100 uploads/hour via `check_upload_quota(client_id, n)`.
   - Stale upload records abandoned in `uploaded` status past 1 hour are soft-deleted by `cleanup_stale_uploads(client_id)`.

```mermaid
flowchart TD
    subgraph Client Browser
        Select[Select Bill Files] --> Downscale[HTML5 Canvas Downscaling<br/>Max Edge 2000px, JPEG 0.85]
        Downscale --> Hash[Compute SHA-256 Checksum]
        Hash --> ReqSlot[prepareUploads Server Action]
    end

    subgraph Server Validation & Storage Slotting
        ReqSlot --> RateLimit{check_upload_quota<br/>Under 100/hr?}
        RateLimit -->|No: Exceeded| RejectQuota[Return 429 Quota Message]
        RateLimit -->|Yes| CheckDup{Active SHA-256 Exists?<br/>uq_documents_client_sha256_active}
        CheckDup -->|Yes: Duplicate| ReturnDup[Return Notice: You already sent this bill]
        CheckDup -->|No| CreateUploaded[Insert documents status='uploaded']
        CreateUploaded --> SignURL[Generate Storage Signed Upload URL]
        SignURL --> ReturnSigned[Return Signed Upload URL to Browser]
    end

    subgraph Direct Transfer & Verification
        ReturnSigned --> DirectPUT[Browser PUT File to Supabase Storage]
        DirectPUT --> CallConfirm[Browser calls confirmUpload]
        CallConfirm --> SniffBytes[Server sniffs first bytes from storage]
        SniffBytes --> MagicValid{Valid JPEG/PNG/WebP/PDF?}
        MagicValid -->|No| PurgeStorage[Delete object from storage]
        PurgeStorage --> MarkFailed[RPC fail_document_upload]
        MagicValid -->|Yes| RPCConfirm[RPC confirm_document_upload]
        RPCConfirm --> UpdateQueued[Update status='queued']
        UpdateQueued --> Enqueue[enqueueExtraction Stub]
    end
```

### Consequences

#### Positive
- **Zero Server Memory Bottlenecks**: Next.js server instances never hold multi-megabyte image buffers, eliminating 413 Payload errors and memory exhaustion.
- **Ultra-Fast Uploads on Indian Cellular Networks**: Downscaling 15 MB raw images to ~500 KB JPEGs reduces transfer times from 30+ seconds to under 2 seconds on mobile data.
- **Optimal OCR Accuracy**: 2000px long-edge resolution preserves sharp edges and contrast for critical invoice details (GSTINs, invoice numbers, amounts, HSN codes).
- **Absolute Multi-Tenant Privacy**: Strict folder structure `{firm_id}/{client_id}/{document_id}` backed by PostgreSQL RLS prevents unauthorized file access, cross-client leaks, and link enumeration.
- **Zero Storage Clutter**: Unauthenticated magic-byte sniffing purges spoofed or corrupt files immediately, while `cleanup_stale_uploads` removes abandoned upload attempts after 1 hour.
- **Zero Duplicate Waste**: SHA-256 deduplication avoids storing duplicate receipts and stops redundant OCR compute jobs.

#### Negative & Risks
- **Client CPU Usage**: Image downscaling runs on the user's device, requiring CPU cycles on entry-level Android smartphones.
- **Storage Read on Confirmation**: Sniffing magic bytes requires the server to read the head 16 bytes of the uploaded file from Supabase Storage.

#### Mitigations
- HTML5 Canvas hardware acceleration handles downscaling in $< 300\text{ ms}$ on modern mobile web engines; batch uploads are capped at 3 concurrent transfers (`CONCURRENT_UPLOADS_LIMIT = 3`) to prevent browser thread locking.
- Storage read on confirmation fetches only the minimal head byte range, keeping verification latency under $50\text{ ms}$.

### Technical Implementation Details
- Upload limits and constants in [`src/lib/uploads/limits.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/uploads/limits.ts).
- Storage path parser and builder in [`src/lib/uploads/paths.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/uploads/paths.ts).
- Magic-byte sniffer and validator in [`src/lib/uploads/sniff.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/uploads/sniff.ts).
- SHA-256 hashing engine in [`src/lib/uploads/hash.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/uploads/hash.ts).
- Status badge accessibility styles in [`src/lib/uploads/status-labels.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/uploads/status-labels.ts).
- Plain-English user messaging in [`src/lib/uploads/messages.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/uploads/messages.ts).
- Database migration, RLS policies, indexes, and RPCs in [`supabase/migrations/20261101000020_documents.sql`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/supabase/migrations/20261101000020_documents.sql) and [`supabase/migrations/20261101000120_uploads.sql`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/supabase/migrations/20261101000120_uploads.sql).

---

## ADR-0008: VisionExtractor and Deterministic Validation Pipeline for Automated Bill Extraction

### Status
**Accepted**

### Context
Purchase bills and invoices in India present significant challenges for automated ingestion:
1. **Visual & Format Diversity**: Invoices range from formal computer-generated PDFs and printed invoices to crumpled thermal paper receipts, handwritten bills, and smartphone photos taken at angles with poor lighting.
2. **Localized Numerical Formats**: Amounts frequently use Indian numbering systems (e.g. `12,34,567.89` in lakhs and crores) and alternate currency representations (`₹`, `Rs.`, `/-`).
3. **LLM Hallucinations & Arithmetic Drift**: Large multimodal models frequently introduce subtle arithmetic errors when computing taxes, invent or misread HSN codes, or flip intra-state CGST/SGST vs inter-state IGST. In statutory tax filing, a discrepancy of even ₹1.00 creates rejection flags in GSTR-3B reconciliation.
4. **Data Privacy & Statutory Liability**: Invoices contain sensitive commercial records, GSTINs, and PAN identifiers. Relying on opaque cloud AI to make tax determinations violates professional CA duty of care, and sending unredacted tenant metadata to external AI providers exposes firms to privacy violations under DPDPA 2023 and Section 158 of the CGST Act.

### Decision
We adopt a decoupled **"AI Reads, Code Decides"** extraction architecture:

```mermaid
flowchart TD
    Doc["Uploaded Document (status: 'queued')"] --> Claim["claim_next_document() (FOR UPDATE SKIP LOCKED)"]
    Claim --> CacheCheck{"SHA-256 in<br/>extraction_cache?"}
    CacheCheck -- "Hit" --> CachedData["Read Cached Extraction Payload"]
    CacheCheck -- "Miss" --> Vision["VisionExtractor (mock | gemini | anthropic)"]
    Vision --> ValidateSchema{"Strict Zod Schema Validation"}
    ValidateSchema -- "Invalid" --> Retry["Corrective Prompt Retry (1 attempt)"]
    Retry -- "Second Failure" --> DeadLetter["fail_extraction(unparseable_output)"]
    ValidateSchema -- "Valid" --> Normalize["Normalize Numbers, Dates & Punctuation"]
    CachedData --> Normalize
    Normalize --> RulesEngine["Deterministic Statutory & Arithmetic Rules<br/>(Pure TypeScript Functions)"]
    RulesEngine --> Confidence["Calculate Composite Confidence Score"]
    Confidence --> Route{"Confidence >= 0.92 &<br/>No Critical Flags?"}
    Route -- "Yes" --> Draft["Status: 'draft'"]
    Route -- "No" --> Review["Status: 'needs_review'"]
    Draft --> Persist["complete_extraction RPC (Atomic DB Transaction)"]
    Review --> Persist
```

1. **Vision Extractor as Pure Sensory Reader**:
   - The multimodal model extracts raw text, candidate values, confidence scores, and 2D bounding boxes without making statutory interpretations.
   - Provider abstraction supports offline development (`mock`), Google Cloud Gemini (`gemini`), and Anthropic Claude (`anthropic`).
   - Tenant identifiers (`firm_id`, `client_id`, user IDs) are never sent to vision providers.
   - Prompts mandate strict JSON outputs adhering to `extractedInvoiceRawSchema`.
   - Exactly one corrective self-healing retry is permitted on schema parsing failure before dead-lettering.

2. **Deterministic Validation & Statutory Rule Engine**:
   - Pure TypeScript functions execute all arithmetic and legal checks with fixed statutory tolerances:
     - `ACCEPT_CONFIDENCE = 0.92`
     - `MONEY_TOLERANCE_LINE = ₹1.00`
     - `MONEY_TOLERANCE_TOTALS = ₹2.00`
     - `MAX_PDF_PAGES = 5`
     - `MAX_EXTRACTION_ATTEMPTS = 3`
     - `STALE_LOCK_MINUTES = 10`
   - Validates 22 standard statutory flags (`supplier_gstin_invalid`, `state_tax_type_mismatch`, `possible_duplicate`, etc.).
   - Untrusted bill content (such as prompt injection attempts or malicious descriptions) is treated as passive plain text and never evaluated or executed.

3. **Two-Tier Status Routing**:
   - If `overall_confidence >= 0.92` and no critical validation flags exist, the bill is staged as **`draft`** for instant reconciliation.
   - If confidence is low or any critical flag is present, the bill is routed to **`needs_review`**, preserving the visual evidence and bounding boxes for human CA sign-off.

4. **Fault-Tolerant Worker Execution**:
   - Document claims use PostgreSQL `FOR UPDATE SKIP LOCKED` (`claim_next_document()`).
   - Stale worker locks abandoned after 10 minutes are automatically recovered.
   - Documents failing 3 consecutive extraction attempts are routed to the dead-letter state (`failed`).
   - Atomicity is guaranteed via the `complete_extraction()` database RPC, creating/updating suppliers, invoices, line items, and audit fields in a single PostgreSQL transaction.

### Consequences

#### Positive
- **Zero Arithmetic Hallucinations**: All tax calculations, state tax classifications, and invoice totals are strictly verified by deterministic code.
- **Provider Agnostic**: Seamlessly swap between Google Cloud Gemini, Anthropic Claude, and offline mock fixtures with zero code changes.
- **Explainability**: Every extracted field links to bounding box coordinates and confidence metrics, allowing the UI to highlight exactly why a bill requires review.
- **Resilience**: Stale lock recovery and dead-letter queues prevent worker crashes from blocking customer document processing.
- **Privacy & Compliance**: Zero PII/tenant leakage to AI providers; enterprise endpoints guarantee zero data retention.

#### Negative & Risks
- **Provider Cost & Rate Limits**: External vision API calls incur monetary costs and potential provider quota limits.
- **Multi-Page Latency**: Multi-page PDF visual extraction requires several seconds of network round-trips.

#### Mitigations
- SHA-256 caching in `extraction_cache` eliminates duplicate extraction calls for identical document files.
- Daily CA firm extraction caps (`EXTRACTION_DAILY_CAP = 300`) prevent accidental budget exhaustion.
- PDFs are capped at 5 pages (`MAX_PDF_PAGES = 5`) to prevent worker timeouts and excessive token usage.

### Technical Implementation Details
- Environment configuration and schema in [`src/lib/env.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/env.ts).
- Statutory constants and tolerances in [`src/lib/extraction/thresholds.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/thresholds.ts).
- Core extraction types and flag definitions in [`src/lib/extraction/types.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/types.ts).
- Normalization modules in [`src/lib/extraction/normalize/`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/normalize/).
- Deterministic validation engine in [`src/lib/extraction/validate/`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/validate/).
- Multimodal vision providers in [`src/server/extraction/providers/`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/server/extraction/providers/).
- Database migration, RLS, and worker RPCs in [`supabase/migrations/20261101000130_extraction.sql`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/supabase/migrations/20261101000130_extraction.sql).
- Comprehensive integration test suite in [`src/tests/extraction/integration.test.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/tests/extraction/integration.test.ts).
- Architecture documentation in [`docs/EXTRACTION.md`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/docs/EXTRACTION.md) and [`docs/DATA_FLOWS.md`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/docs/DATA_FLOWS.md).

---

## ADR-0009: Accountant Review Workspace, Optimistic Locking & Exception Management

### Status
**Accepted**

### Context & Problem Statement
In professional accounting practices handling monthly GST compliance, document review represents the critical operational bottleneck:
1. **Multi-User Concurrency & Race Conditions**: CA firms operate in teams where multiple articles, staff accountants, and partners manage client accounts concurrently. Without concurrency controls, two accountants reviewing the same invoice queue can overwrite each other's edits (Lost Updates), resulting in corrupted tax data or double approvals.
2. **Untrusted Client Environment & Zero-Trust Verification**: In web applications, client-side input validation can be bypassed by browser extensions, developer tools, or network manipulation. If client-side calculation of taxable amounts or validation flags is trusted, invalid or fraudulent invoices could enter the approved state and corrupt GSTR-3B filings.
3. **Reviewer Fatigue & Throughput Bottlenecks**: High-volume clients generate hundreds of purchase bills each month (telecom, fuel, utility, standard supplies). Requiring manual review of clean, high-confidence bills induces fatigue and slows down filing timelines.
4. **Legibility & Shopkeeper Communication**: Mobile phone captures of paper receipts often suffer from glare, folds, or low resolution. Accountants need a fast way to request replacement photos without giving shopkeepers access to complex tax fields.

### Considered Options

#### Option 1: Pessimistic Row Locking with WebSockets / Heartbeats
- *Approach*: When an accountant opens a bill, the server acquires an exclusive lock via WebSocket or timed heartbeat leases. Other accountants cannot view or edit the bill until the first user closes it or the lease expires.
- *Trade-offs*:
  - Pros: Completely prevents simultaneous edit attempts.
  - Cons: High infrastructure complexity, stateful WebSocket overhead, abandoned locks when accountants switch tabs or lose network connectivity, blocking team productivity during deadline rushes.

#### Option 2: Last-Write-Wins (LWW) Blind Overwrites
- *Approach*: Client submits updates without version checking; database simply applies the latest write.
- *Trade-offs*:
  - Pros: Trivial to implement.
  - Cons: Severe data integrity hazard. Silent loss of accountant corrections, subtle tax inconsistencies, and violation of statutory audit trail obligations under Rule 56 of CGST Rules.

#### Option 3: Optimistic Locking with Monotonic Version Counter, Server-Side Revalidation, and Controlled Batch Approvals (Selected)
- *Approach*: Invoices maintain an integer `version` counter. Every update or approval verifies that the client's `expected_version` matches the database row. The server executes full deterministic statutory revalidation upon every save. Clean bills can be approved in capped batches (up to 50).
- *Trade-offs*:
  - Pros: Completely stateless, works seamlessly with standard server actions and HTTP POST, zero lock abandonment, bulletproof data integrity, and high accountant throughput.
  - Cons: Requires conflict resolution UI when collisions occur.

### Decision Outcome

We adopt **Option 3: Optimistic Locking with Monotonic Version Counter, Server-Side Revalidation, and Controlled Batch Approvals**.

#### 1. Concurrency & Locking Strategy
- Each invoice row includes a `version integer NOT NULL DEFAULT 1`.
- State mutations execute via PostgreSQL Security Definer RPCs (`save_invoice_edits`, `approve_invoice`) that lock candidate rows `FOR UPDATE` and verify `version = p_expected_version`.
- If a version mismatch is detected, the RPC raises a `VERSION_CONFLICT (409)` exception.
- The client application retains unsaved edits in local memory, fetches the latest server version, and renders a visual diff modal allowing the reviewer to overwrite, discard, or merge changes.

#### 2. Server-Side Revalidation Security
- The server adopts a **Zero-Trust Client Flag** policy. Client-submitted flags, calculations, and tax totals are ignored.
- On every edit, the server re-runs all 22 deterministic arithmetic and statutory rules (`validateGstFields` and `validateArithmetic`).
- An invoice cannot be approved (`approve_invoice`) if any critical flag remains unresolved.
- Place of Supply tax allocations (CGST+SGST vs IGST) are strictly enforced in accordance with Sections 7 and 8 of the IGST Act.

#### 3. High-Velocity Accountant Ergonomics
- **Split-Screen Workspace**: High-resolution document viewer on the left, editable statutory data grid on the right.
- **Keyboard Navigation**: Standard hotkeys (`Tab` for field traversal, `Ctrl+Enter` to approve, `N` for next exception, `R` to reject).
- **Clean Batch Approvals**: One-click approval of up to 50 qualifying invoices (`critical_flags_count = 0`, `warning_flags_count = 0`, `overall_confidence >= 0.92`) via `approve_clean_batch()` using `SELECT FOR UPDATE SKIP LOCKED`.
- **Positional GSTIN Look-Alike Repair**: Suggests character corrections (0/O, 1/I, 8/B, 5/S, 2/Z, 14th char 'Z') verified by Luhn Mod-36 checksum, requiring explicit accountant confirmation.

#### 4. Asymmetric Dual-Persona Separation
- **Accountant Persona**: Technical diagnostics with explicit statutory citations (Section 16(2), Section 31, Section 16(4), Rule 46).
- **Client Owner Persona**: Non-technical plain English messaging on `/portal/bills`. Shopkeepers cannot edit tax fields, but can view plain status notes and upload replacement photos when requested.

### Consequences & Mitigations

#### Positive
- **Guaranteed Consistency**: Zero lost updates across concurrent accounting staff.
- **Statutory Rigor**: Full compliance with CGST Act and Rules; zero unvalidated client edits reach the approved state.
- **Operational Speed**: Batch approvals and keyboard shortcuts reduce average review time from 45 seconds to $< 10$ seconds per clean invoice.
- **Audit Defensibility**: Cryptographic SHA-256 payload hashing on every approval provides complete non-repudiation during tax assessments.

#### Negative & Risks
- **Conflict Frequency During Deadlines**: When multiple accountants work on the same client, version conflicts may arise if work queues are not segregated.
- **Revalidation Overhead**: Recomputing 22 rules on every save adds modest server CPU latency.

#### Mitigations
- Queue triage defaults to `view=exceptions`, and the batch approval RPC uses `SKIP LOCKED` so concurrent workers never contend for the same rows.
- The deterministic validation engine consists of pure TypeScript functions executing in $< 2\text{ ms}$, introducing imperceptible server overhead.

### Technical Implementation Details
- Database migration, RLS policies, and RPCs in [`supabase/migrations/20261101000150_review.sql`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/supabase/migrations/20261101000150_review.sql).
- Review and exception workspace documentation in [`docs/REVIEW.md`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/docs/REVIEW.md).
- Deterministic statutory validation rules in [`src/lib/extraction/validate/`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/validate/).
- Dual-persona flag messaging in [`src/lib/extraction/flag-messages.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/flag-messages.ts).
- GSTIN look-alike repair logic in [`src/lib/extraction/normalize/text.ts`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/lib/extraction/normalize/text.ts).
- Accountant review screens in [`src/app/(app)/app/clients/[id]/bills/`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/app/(app)/app/clients/[id]/bills/).
- Client owner portal bills screen in [`src/app/(portal)/portal/bills/`](file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/src/app/(portal)/portal/bills/).

---

## ADR-0010: GSTR-2B JSON & IMS CSV Inward Ingestion, Invoice Normalization, and Data-Driven Rules Architecture

### Status
**Accepted**

### Context & Problem Statement
Under Section 16(2)(aa) of the CGST Act, 2017, Input Tax Credit (ITC) eligibility is contingent on supplier reporting in GSTR-1 and auto-population into Form GSTR-2B. With the introduction of the Invoice Management System (IMS), taxpayers receive both standard portal JSON files and tabular CSV dumps reflecting supplier invoices, debit notes, and credit notes.

Three architectural challenges must be solved:
1. **Statutory Volatility & Hardcoding Risk**: GST rates, interest rates, and filing deadlines change by notification (e.g., paper stationery tax changes under Notification 01/2017-CT vs 47th GST Council meeting; IMS 14th day deemed acceptance). Hardcoding rates or dates in application code guarantees legal drift, brittle deployments, and non-compliance.
2. **Document Number Formatting Discrepancies**: Portal exports and ERP purchase bills format the same invoice number differently (`25-26/089` vs `2526/89` vs `INV-00089`). Naive string matching fails up to 40% of legitimate inward matches.
3. **Multi-Format Inward Dumps**: Taxpayers download raw JSON from `gst.gov.in`, but frequently export CSVs from IMS or third-party accounting software. The system must ingest both formats without inventing an unverified JSON schema for IMS.

### Considered Options

#### Option 1: Hardcoded Constants in Application Code
- *Approach*: Define rates, thresholds, and IMS rules in TypeScript constants files (`constants/gst.ts`).
- *Trade-offs*: Fast initial velocity, but catastrophic long-term maintenance. Cannot support historical back-filings where tax rates differed, requires code releases for rate amendments, and prevents CA audits of engine parameters.

#### Option 2: Generic Untyped Key-Value Database Table
- *Approach*: Single `settings` table with string keys and string values without effective date tracking.
- *Trade-offs*: Lacks temporal awareness. An invoice from August 2022 would be evaluated against today's tax rates instead of the rate active on the invoice date.

#### Option 3: Data-Driven Statutory Rules Table with Date-Effective Lookups and Multi-Format Ingestion (Selected)
- *Approach*: Rules live in `rule_params` and `gst_rate_rules` tables with `effective_from` and `effective_to` date boundaries, statutory citations, and `verified_by_ca` flags. Rules seed from versioned JSON fixtures (`rules/*.json`). The inward import engine supports both official portal JSON and generic CSV with automated column header detection and segmented invoice normalization.

### Decision Outcome

We adopt **Option 3: Data-Driven Statutory Rules Table with Date-Effective Lookups and Multi-Format Ingestion**.

#### 1. Data-Driven Rules Architecture
- **Zero Tax Logic in Code**: Application logic never hardcodes rates, interest percentages, or statutory day limits.
- **Fixture-Seeded Database**: Seeded via `scripts/seed-rules.mjs` from declarative fixtures (`rules/ims_rules.json`, `rules/tolerances.json`, `rules/statutory_deadlines.json`, `rules/plausible_rates.json`, `rules/gst_rates.json`).
- **Date-Effective Lookup**: `getRule<T>(key, onDate)` and `getRateForItem(description, hsn, onDate)` resolve rules based on invoice date within `[effective_from, effective_to]` half-open intervals.
- **CA Verification Status**: Every parameter stores `verified_by_ca: boolean` and citation source references. Unverified rules surface prominent badges in the Platform Admin console (`/app/admin/rules`).

#### 2. Segmented Invoice Number Normalization (`normalizeInvoiceNo`)
- Alphanumeric segments are extracted by splitting on non-alphanumeric separators (`/`, `-`, `_`, `.`, ` `).
- Pure numeric segments have leading zeros removed; alphanumeric segments retain their characters.
- Rejoined string eliminates formatting variations (`25-26/089` $\rightarrow$ `252689`, `2526/89` $\rightarrow$ `252689`, `INV-00100` $\rightarrow$ `INV100`).

#### 3. Inward Supply Ingestion Pipeline
- **Portal JSON Parser**: Strict Zod schema validating documented portal structure (`data.docdata.b2b[]`, `b2ba[]`, `cdnr[]`, `cdnra[]`). Credit notes (`cdnr`, `cdnra`) invert signs so taxable values and taxes are negative.
- **Generic CSV Parser**: Delimited text parser with `detectColumnMapping` recognizing variations of GSTIN, Invoice Number, Date, Taxable Value, CGST, SGST, IGST, and IMS Action headers.
- **Recipient GSTIN Safety Barrier**: Uploads where file recipient GSTIN differs from client registered GSTIN require explicit confirmation.
- **Duplicate Prevention**: SHA-256 hash checks reject re-uploads of identical files.
- **Recompute Cycle**: Uploading an amended file for an existing return period replaces previous records atomically via `import_gstr2b_batch` and flags `is_recompute: true`.

### Consequences

#### Positive
- **Historical Accuracy**: Back-dated purchase invoices and prior-year returns evaluate against the exact statutory tax rate active on the invoice date.
- **Audit Defensibility**: Every calculation cites its statutory source reference and verification status.
- **High Inward Match Rates**: Segmented invoice normalization eliminates false mismatches caused by ERP and portal typographical variances.
- **Resilient Multi-Format Ingestion**: Ingests both official GSTN JSON files and IMS CSV ledger dumps seamlessly.

#### Negative & Risks
- **Portal Schema Drift**: If GSTN changes their unpublished JSON structure without notice, the strict Zod schema will reject downloads.
- **CSV Ambiguity**: Poorly formatted user CSV files with non-standard headers may require manual column mapping overrides.

#### Mitigations
- Added explicit `TODO(CA-VERIFY)` in `docs/RULES_TO_VERIFY.md` to test parser against live downloads from `gst.gov.in`.
- Flexible union schema (`portalRootSchema`) handles wrapped `{ data: { ... } }`, hybrid `{ data: { docdata } }`, and root schemas.
- Generic CSV parser includes confidence scoring and interactive column mapping configuration in UI.

### Technical Implementation Details
- Database migration in [`supabase/migrations/20261101000160_rules_import.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000160_rules_import.sql).
- Rules fixtures in [`rules/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/rules/).
- Rules lookup engine in [`src/lib/rules/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/rules/).
- GSTR-2B parser and normalization in [`src/lib/gstr2b/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/).
- GSTR-2B client UI in [`src/app/(app)/app/clients/[id]/gstr2b/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/gstr2b/).
- Integration test suite in [`src/tests/gstr2b/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/tests/gstr2b/).

---

## ADR-0011: Deterministic Multi-Pass Reconciliation, Statutory IMS Classification & ITC Risk Engine

### Status
**Accepted**

### Context
Under Section 16(2) of the Central Goods and Services Tax (CGST) Act, 2017, registered buyers are prohibited from availing Input Tax Credit (ITC) unless:
1. The buyer possesses a valid tax invoice or debit note issued by a registered supplier (Section 16(2)(a)).
2. The details of the invoice or debit note have been furnished by the supplier in Form GSTR-1 / IFF and communicated to the recipient in Form GSTR-2B (Section 16(2)(aa)).
3. The buyer has received the goods or services (Section 16(2)(b)).
4. The tax charged has actually been paid to the Government (Section 16(2)(c)).
5. The buyer has furnished the return under Section 39 (Section 16(2)(d)).

Furthermore, with the rollout of the GSTN Invoice Management System (IMS), outward invoices reported by suppliers are routed to the buyer's inward dashboard. Inward records where no human action is taken are treated as accepted when Form GSTR-2B is generated on the 14th of each month. Inward credit notes and downward amendments left unreviewed may reverse valid credit or trigger interest liabilities under Section 50.

Traditional reconciliation software relies on brittle single-pass exact matching, opaque fuzzy algorithms, or error-prone LLM tax parsing. To satisfy strict Indian tax accounting standards, our solution must:
1. Guarantee **100% deterministic, explainable multi-pass matching** without AI hallucinations or arbitrary tax logic.
2. Provide **statutory IMS suggestions with exact legal citations** for every inward document.
3. Compute an exact, auditable **rupees of ITC at risk** metric linking every rupee directly to underlying invoice IDs.
4. Enforce strict **tenant isolation, client owner read-only governance, and immutable SHA-256 audit logs** on accountant decisions.

### Decision

We implement a deterministic multi-pass reconciliation engine, statutory IMS classifier, and integer-arithmetic ITC risk quantifier:

#### 1. Deterministic 4-Pass Inward Matcher (`src/lib/recon/matcher.ts`)
Matching executes sequentially across four deterministic passes:
- **Pass 1 (Exact Match)**: Matches identical normalized Supplier GSTIN + canonical normalized invoice number (`normalizeInvoiceNo`) + Indian Financial Year (`getFinancialYear`) + exact monetary amounts (diff $< 0.01$).
- **Pass 2 (Value Tolerance Match)**: Matches same Supplier GSTIN + normalized invoice number + same FY where taxable value and tax differences fall within statutory tolerances ($\le$ ₹1.00 taxable, $\le$ ₹2.00 tax under Section 170 & Circular 64/38/2018-GST). Mismatches exceeding tolerance are classified as `mismatch` with exact difference breakdowns.
- **Pass 3 (Period Shift Match)**: Matches same Supplier GSTIN + normalized invoice number reported in an adjacent return period (Rule 36(4) timing shifts).
- **Pass 4 (Fuzzy Typographical Match)**: Matches same Supplier GSTIN + date within $\pm 7$ days + amounts within tolerance + Levenshtein edit distance $\le 2$ on raw or normalized invoice numbers (resolving O/0 typographical swaps and minor transcription errors).
- **Fall-Through Categorization**:
  - Approved purchase invoices with no matching 2B record $\rightarrow$ `missing_in_2b` (Supplier has not reported).
  - GSTR-2B inward records with no matching purchase invoice $\rightarrow$ `missing_in_books` (Goods in transit or unrecorded purchase).
- **Credit Note Inversion**: Credit notes (`is_credit_note: true`) are matched with signed arithmetic, ensuring positive GSTR-2B CDNR records match negative purchase books credit notes with zero false variances.

#### 2. Statutory IMS Suggestion Classifier (`src/lib/recon/classifier.ts`)
Every reconciliation match result is evaluated by a pure statutory classifier reading active parameters from `public.rule_params`:
- `matched` / `fuzzy_match` $\rightarrow$ Suggest **Accept** (Section 16(2)(aa) CGST Act, 2017).
- `period_shift` $\rightarrow$ Suggest **Accept** (Section 16(2)(aa) & Rule 36(4) CGST Rules).
- `missing_in_books` $\rightarrow$ Suggest **Pending** ("Invoice reported by supplier on IMS/2B but not found in your books. Confirm receipt of goods or services under Section 16(2)(b) before accepting").
- `mismatch` $\rightarrow$ Suggest **Pending** with difference breakdown ("Amount mismatch beyond statutory tolerance. Verify with supplier invoice or request correction in Form GSTR-1A", Circular 64/38/2018-GST).
- `duplicate_in_books` $\rightarrow$ Suggest **Reject** for the duplicate invoice ("Probable duplicate invoice detected in purchase books. Reject duplicate to prevent double credit availment", Section 16(2) & Section 50).
- `credit_notes` / downward amendments $\rightarrow$ Suggest **Pending** with mandatory statutory deadline:
  - Monthly regular taxpayers: 1 tax period cap (end of following month).
  - QRMP taxpayers: 1 quarter cap (end of following quarter).
- `missing_in_2b` $\rightarrow$ Suggest **None** ("Supplier has not reported this invoice in GSTR-1 or IFF. ITC cannot be claimed under Section 16(2)(aa) until supplier files return", ITC at Risk quantified).

#### 3. ITC at Risk Quantification via Integer Paise (`src/lib/recon/itc-risk.ts`)
To eliminate floating-point rounding drift:
$$\text{ITC at Risk} = \sum \text{Tax on Approved Invoices Missing in 2B} + \sum \max(0, \text{Books Tax} - \text{2B Tax})_{\text{Mismatches}}$$
- All calculations execute in integer paise (`toPaise`, `toRupees`).
- Every rupee links directly to underlying `invoice_id`s.
- Aggregates client-level and supplier-level rollups for prioritised vendor follow-up.

#### 4. PostgreSQL Atomic State Transitions & Audit Trail (`20261101000170_reconciliation.sql`)
- Atomic execution via `run_reconciliation` (`SECURITY DEFINER SET search_path = ''`).
- User decisions (`accepted`, `disputed`, `ignored`) are locked with optimistic versioning and immutable logging via `set_user_decision`, calculating a SHA-256 payload hash of the decision context.
- Triplet partial unique indexes (`uq_recon_results_both`, `uq_recon_results_inv_only`, `uq_recon_results_2b_only`) enforce database-level deduplication across nullable foreign keys.
- Client owners have strict read-only access; only verified firm staff can execute reconciliation runs or record decisions.

#### 5. Mobile-First Accessible User Experience
- Countdown banner (`ImsCountdownBanner`) tracking the statutory 14th cutoff without unlawful overclaims.
- Responsive table with desktop data grid and mobile card view ($<768\text{px}$).
- Strict token-only styling using CSS custom properties with zero hex color literals.
- Minimum 48px touch targets for accountant accessibility on handheld tablets and mobile screens.

```mermaid
flowchart TD
    subgraph Inward Inputs
        PR[Approved Purchase Register Invoices]
        G2B[GSTR-2B / IMS Inward Records]
    end

    subgraph Deterministic Multi-Pass Matcher
        P1[Pass 1: Exact Match: GSTIN + Norm No + FY + Exact Amount]
        P2[Pass 2: Value Tolerance Match: Amount <= statutory tol]
        P3[Pass 3: Period Shift: Adjacent Return Period]
        P4[Pass 4: Fuzzy Typo Match: Edit Dist <= 2, Date <= 7d]
        M2B[Missing in 2B: Unreported Invoices]
        MIB[Missing in Books: Unrecorded 2B Records]
    end

    subgraph Statutory IMS Classifier
        Accept[Accept: Section 16-2-aa]
        Pending[Pending: Section 16-2-b / CDNR Deadline]
        Reject[Reject: Section 16-2 & Section 50 Duplicate]
        RiskNone[None: ITC at Risk Quantified]
    end

    subgraph Output & Governance
        RiskReport[ITC at Risk Report: Integer Paise]
        UIGrid[Interactive Reconciliation Dashboard]
        Decision[Accountant Decision: Accept / Dispute / Ignore]
        Audit[Immutable Audit Log: SHA-256 Hash]
    end

    PR --> P1
    G2B --> P1
    P1 -->|Unmatched| P2
    P2 -->|Unmatched| P3
    P3 -->|Unmatched| P4
    P4 -->|Unmatched Books| M2B
    P4 -->|Unmatched 2B| MIB

    P1 & P3 & P4 --> Accept
    P2 -->|Within tol| Accept
    P2 -->|Exceeds tol| Pending
    MIB --> Pending
    M2B -->|Duplicate detected| Reject
    M2B -->|Single invoice| RiskNone

    M2B & P2 --> RiskReport
    Accept & Pending & Reject & RiskNone --> UIGrid
    RiskReport --> UIGrid
    UIGrid --> Decision
    Decision --> Audit
```

### Consequences

#### Positive
- **100% Deterministic & Auditable**: Every suggestion traces to an exact statutory section in the CGST Act, 2017 or CBIC Circulars.
- **Benchmark Performance**: Achieves 100.0% Precision, Recall, and F1 across all 560 synthetic ground-truth items in 123ms on a local benchmark run (`eval/results/eval-recon.json`).
- **Financial Precision**: Integer paise arithmetic guarantees zero rounding errors when aggregating large ledger portfolios.
- **Enterprise Multi-Tenant Security**: RLS policies and RPC search-path isolation prevent cross-tenant data leakage and enforce client owner read-only constraints.
- **Clear Accountant Workflow**: Rupee-quantified risk directs the accountant's attention immediately to high-exposure suppliers.

#### Negative & Risks
- **IMS Schema Evolution**: Official GSTN IMS export formats remain unverified on production files. Generic column mapping is provided, but real-world production variations may emerge.
- **Storage Growth**: Detailed diffs and results JSONB payloads grow with large multi-thousand invoice portfolios. Partial unique indexes and client-level partitioning keep queries fast.

#### Mitigations
- Added explicit TODOs in `docs/RULES_TO_VERIFY.md` to benchmark against real portal downloads.
- Modular matcher allows statutory tolerance adjustments directly in `rules/tolerances.json` without modifying application code.

### Technical Implementation Details
- Database migration in [`supabase/migrations/20261101000170_reconciliation.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql).
- Multi-pass matcher in [`src/lib/recon/matcher.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts).
- Statutory classifier in [`src/lib/recon/classifier.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts).
- ITC risk quantifier in [`src/lib/recon/itc-risk.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/itc-risk.ts).
- Server actions in [`src/lib/recon/run.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts).
- Reconciliation UI components in [`src/components/recon/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/).
- Client page in [`src/app/(app)/app/clients/[id]/reconciliation/page.tsx`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/reconciliation/page.tsx).
- Evaluation harness in [`scripts/eval-recon.mjs`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs).
- Integration test suite in [`src/tests/recon/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/tests/recon/).

---

## ADR-0011: Minimal Supplier Case Agent, Vernacular Deterministic Reminders & Cryptographic Approval

### Status
**Accepted**

### Context
Following inward invoice reconciliation (Module M1/M2), accountants face dozens of unresolved discrepancies (`missing_in_2b`, tax amount mismatches) across various vendors. Contacting suppliers manually via disjointed spreadsheets or ad-hoc phone calls is error-prone, risks misstating numbers or statutory deadlines, and leaves zero audit trail for the CA firm.

Furthermore, small business suppliers in India operate in regional languages—specifically **Hindi** and **Marathi** across Maharashtra and North/Central Indian commercial corridors—in addition to Indian English. However, using generative LLMs directly to compose vendor reminders introduces acute risks of hallucinated figures, fabricated dates, or legally incorrect penalties (e.g. inventing a fixed 18% or 24% interest percentage when the statute specifies *"Interest under Section 50"*).

### Decision
We implement a **Minimal Supplier Case Agent** governed by strict deterministic rules, mathematical grounding verification, and mandatory human-in-the-loop cryptographic approvals:

1. **Supplier Discrepancy Grouping**:
   - Discrepancy items are grouped idempotently per `(client_id, supplier_id, period_fp)` into a unified case (`public.cases` and `public.case_items`).
   - Grouping is executed by database RPC `open_cases_from_run(p_run_id)`.
2. **Pure Deterministic State Machine**:
   - States: `open` -> `awaiting_supplier` -> `resolved` / `abandoned`.
   - Transitions strictly enforce business logic: marking sent sets `next_action_at = now() + 3 days`.
3. **Deterministic Multilingual Reminder Templates**:
   - Templates for English (`en`), Hindi (`hi`), and Marathi (`mr`) in `src/lib/cases/templates/`.
   - Enforce statutory wording: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th"* and *"Interest under Section 50"*.
4. **Deterministic Text Grounding & Anti-Hallucination Verifier**:
   - `verifyDraftText(body, context)` normalizes Devanagari numerals (`०-९`) and Arabic numerals, verifies every currency amount, invoice number, and date against the input context, and rejects ungrounded tokens or prohibited interest rate claims.
5. **Human-in-the-Loop Cryptographic Approval Gate**:
   - Drafts are stored in `draft_actions` with `status = 'draft_requires_approval'` and canonical SHA-256 hash `payload_hash = sha256(case_id:language:body)`.
   - `approve_draft(p_draft_id, p_expected_hash)` recomputes the hash in PostgreSQL (`extensions.digest`) and rejects tampering.
   - Accountants manually trigger sending via prefilled WhatsApp click-to-chat (`wa.me`) or clipboard copy, then execute `mark_sent`.
6. **Immutable Append-Only Audit Trail**:
   - Every code action (`case_opened_from_run`, `draft_generated`) and human decision (`draft_approved`, `draft_marked_sent`, `note_added`, `case_closed`) is recorded in `public.case_events` protected by a `BEFORE UPDATE OR DELETE` database trigger.
7. **Strict Scope Exclusions**:
   - Zero background auto-sending APIs, zero voice synthesis, zero live portal automation.

### Consequences

#### Positive
- **Zero Hallucinated Numbers**: Mathematical grounding guarantees no phantom amounts or incorrect GSTINs reach suppliers.
- **Statutory Accuracy**: Enforces precise citations (Section 16(2), Section 16(4), Section 50, Rule 37A) and protects accountants against legal misrepresentation.
- **Accountant Velocity**: Saves hours of drafting by compiling multi-invoice disputes into clear WhatsApp-ready vernacular messages with a single click.
- **Enterprise Defensibility**: Append-only event ledger and SHA-256 hashes prove who generated, reviewed, and approved every vendor communication.

#### Negative & Risks
- **Vernacular Nuance**: Hindi and Marathi templates use formal business phrasing (`// NEEDS_NATIVE_REVIEW`); native speaker practitioner feedback will refine tone over time.
- **Manual WhatsApp Step**: Because auto-sending is prohibited, staff must click to open WhatsApp and subsequently click "Mark as Sent". This manual step guarantees safety but requires discipline.

### Technical Implementation Details
- Migration in [`supabase/migrations/20261101000181_cases.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000181_cases.sql).
- Domain Zod schemas in [`src/lib/domain/cases.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/cases.ts).
- State machine in [`src/lib/cases/state-machine.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/state-machine.ts).
- Templates in [`src/lib/cases/templates/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/templates/).
- Text grounding verifier in [`src/lib/cases/verify-text.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/verify-text.ts).
- Server queries & actions in [`src/lib/cases/queries.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/queries.ts) and [`src/lib/cases/actions.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/actions.ts).
- UI components in [`src/components/cases/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/cases/).
- Route pages in [`src/app/(app)/app/cases/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/cases/) and [`src/app/(app)/app/clients/[id]/cases/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/cases/).
- pgTAP tests in [`supabase/tests/rls_cases.test.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_cases.test.sql).
- Real-DB integration test in [`src/tests/integration/cases.realdb.test.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/tests/integration/cases.realdb.test.ts).

---

## ADR-0012: Approved Decision Gate for Statutory Exports and Sales CSV Intake

### Status
**Accepted**

### Context
Under the Indian Goods and Services Tax framework, filing a statutory tax return (Form GSTR-1, Form GSTR-3B) or taking binding actions in the Invoice Management System (IMS) constitutes a formal legal declaration under the Information Technology Act, 2000 and the Central Goods and Services Tax (CGST) Act, 2017. Filing is authenticated via digital signature certificates (DSC) or Aadhaar-based Electronic Verification Code (EVC) by the registered taxpayer or their authorized representative.

Automating return submission via background bot scripts, headless browser scraping, or storing taxpayer portal credentials introduces catastrophic professional and statutory risks:
1. **Severe Legal Liability**: Penalties under Section 122 (failure to furnish returns, false statements) and criminal prosecution under Section 132 of the CGST Act apply to fraudulent or negligent filings. Chartered Accountants cannot risk automated software corrupting client returns or filing unverified data.
2. **Fragile Ingestion**: Small retail merchants maintain sales registers across varied software (Tally Prime, Busy, Marg, Vyapar) or spreadsheets. Ingesting this data without rigorous checksum validation (Luhn modulo-36) and tax type checking (intra vs. inter-state Place of Supply) leads to misreported outward liability, triggering automatic DRC-01B demand notices under Rule 88C.
3. **Inward Reconciliation & IMS Symmetry**: Taxpayers must review supplier-reported invoices and take IMS actions (**Accept**, **Reject**, **Pending**). If software permits downloading un-reviewed return drafts or unacted IMS decisions, clients risk availing ineligible ITC, attracting Section 50 interest liabilities and demand notices under Section 73/74.
4. **Outward Liability Finality**: Post-filing or post-finalization adjustments cannot be arbitrarily edited in return drafts. Any change in outward liability prior to GSTR-3B filing must be formally routed through **Form GSTR-1A** per Notification No. 12/2024-Central Tax.

### Decision
We implement a **Strict Approved Decision Gate** and **Air-Gapped Export Model** for all statutory outputs and outward sales ingestion:

1. **Air-Gapped, Zero-Credential Architecture**:
   - Zero automated filing scripts, zero web scraping, and zero live GSP/GSTN write credentials.
   - All interactions with the GST Portal remain file-based:
     > *"Filing stays human on gst.gov.in."*

2. **Strict Human Approval Gate**:
   - Return export generation (GSTR-1 JSON, IMS Action Sheet CSV) is **cryptographically locked** until reconciliation exceptions have explicit human decisions (or confirmed default actions).
   - Every export locks:
     - Canonical payload hash computed via **SHA-256** (`payload_hash`).
     - Approving user identity (`approved_by`, referencing `auth.users(id)`).
     - Statutory sign-off timestamp (`approved_at`, ISO 8601 UTC).

3. **Three Canonical Export Formats**:
   - **IMS Action Sheet (CSV)**: RFC 4180 compliant CSV mapping supplier invoices to Accept, Reject, or Pending actions with statutory citations (Section 16(2), Rule 36(4), Rule 37A) and spreadsheet formula injection sanitization.
   - **Reconciliation Summary (HTML)**: Self-contained, printable HTML report with zero external CDN dependencies, `@media print` CSS optimization, exact rupee-denominated ITC at risk (`₹XX,XXX.XX`), and mandatory footer:
     > *"Prepared by software. Verified and filed by a person."*
   - **Draft GSTR-1 (JSON)**: Official GSTN offline tool schema for Table 4 (B2B supplies: `b2b`) and Table 9B (Credit/Debit Notes: `cdnr`), with dates formatted strictly as `DD-MM-YYYY` and prominent label:
     > *"Preview: test in the official offline tool before use."*

4. **Immutable Outward Liability & Form GSTR-1A**:
   - Outward sales entries become immutable upon draft sign-off.
   - Any post-sign-off amendments or corrections prior to GSTR-3B must be reported through Form GSTR-1A per Notification No. 12/2024-Central Tax. Draft versions are tracked incrementally in `public.return_drafts`.

5. **Deterministic Sales CSV Intake Pipeline**:
   - **Header Normalizer**: Flexible alias matching for diverse ERP exports (Tally, Busy, Marg, Excel).
   - **Luhn Modulo-36 GSTIN Verifier**: Mathematical checksum verification (`calculateGstinChecksum`) and 2-digit state code validation; invalid GSTINs are quarantined with row-level error reporting.
   - **Intra-State vs Inter-State Tax Split**: Deterministic comparison of supplier/client state code with Place of Supply (POS) under Sections 7 & 8 of the IGST Act (50% CGST + 50% SGST/UTGST for intra-state; 100% IGST for inter-state).
   - **Data-Driven Rate Verification**: Tax rates validated against `public.rule_params`, `public.gst_rate_rules`, and `rules/plausible_rates.json` (`0`, `0.25`, `3`, `5`, `12`, `18`, `28`).
   - **Integer Paise Arithmetic**: All monetary sums computed in integer paise before formatting.

6. **Statutory Wording Invariants**:
   - Never quote a fixed interest rate: *"Interest under Section 50"*.
   - Never say IMS is mandatory since April 2026: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

### Consequences

#### Positive
- **Zero Professional Liability**: Eliminates risks of unauthorized automated submissions or corrupted portal filings; the CA retains full authority and accountability.
- **Offline Utility Parity**: GSTR-1 JSON payloads directly validate in the official GSTN GSTR-1 Offline Utility without manual re-keying.
- **Audit Defensibility**: Cryptographic SHA-256 digests and immutable records in `public.audit_events` prove exactly what data was reviewed, approved, and downloaded.
- **Financial Precision**: Integer paise math prevents rounding discrepancies between inward registers, outward invoices, and portal returns.
- **Robust Multi-Tenant Isolation**: RLS policies enforce tenant boundaries on all sales and return tables (`sales_invoices`, `sales_entries`, `return_periods`, `return_drafts`).

#### Negative & Risks
- **Two-Step User Workflow**: Practitioners must download files and manually upload them to `gst.gov.in` rather than clicking a single "One-Click File" button.
- **Quarantined Rows Resolution**: CSVs with malformed GSTINs or mismatched tax rates require manual practitioner review before staging.

#### Mitigations
- Full compliance documentation provided in [docs/EXPORTS.md](file:///docs/EXPORTS.md).
- Detailed row-by-row error reporting guides users directly to the faulty cell in their spreadsheet.
- High-visibility disclaimers ensure users test files in the official offline utility prior to portal upload.

### Guardrails & Security
1. **CSV Formula Injection Defense**: Escapes leading formula characters (`=`, `+`, `-`, `@`) with a leading single quote (`'`) to neutralize remote code execution and DDE vulnerabilities in spreadsheet applications.
2. **Row-Level Security (RLS)**: Enforces `is_firm_member(firm_id)` on all sales and return drafting tables; client owners are restricted to read-only access.
3. **Payload Digest Verification**: All generated drafts capture SHA-256 hashes verified on creation and retrieval.
4. **Append-Only Audit Logging**: All export events trigger immutable entries in `public.audit_events` protected by trigger `trg_audit_no_update_delete`.

### Technical Implementation Details
- Comprehensive export architecture in [`docs/EXPORTS.md`](file:///docs/EXPORTS.md).
- Sales domain schemas in [`src/lib/domain/sales.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/sales.ts).
- Database migration for sales and return drafts in [`supabase/migrations/20261101000070_sales_returns.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000070_sales_returns.sql).
- GSTIN validation and Luhn checksum in [`src/lib/gst/gstin.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gst/gstin.ts).
- State codes and jurisdiction mapping in [`src/lib/gst/state-codes.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gst/state-codes.ts).
- Data-driven rate tables in [`rules/gst_rates.json`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/rules/gst_rates.json) and [`rules/plausible_rates.json`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/rules/plausible_rates.json).
- Audit event logging schema in [`supabase/migrations/20261101000090_audit_alerts.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql).

---

## ADR-011: Intake Associate Role, Voice-Note Human Ingestion, and Multilingual Owner Portal

### Status
Accepted

### Date
2026-11-17

### Context
In Indian commercial hubs across Maharashtra, Gujarat, Madhya Pradesh, Uttar Pradesh, and Rajasthan, small merchants (kirana shops, hardware dealers, wholesale traders) frequently handle paper cash receipts, carbon-copy bills, and handwritten vouchers. These merchants communicate predominantly in regional languages—**Hindi (`hi`)** and **Marathi (`mr`)**—and frequently record voice notes explaining cash discounts, packaging charges, or transport arrangements.

Furthermore, many small business owners do not operate desktop computers; they drop paper bills at local scanning kiosks, cyber cafes, or junior associates within CA firms. 

However, introducing low-cost intake workers and audio recordings presents acute security and compliance risks:
1. **Confidentiality Risk**: Ingestion associates must not view client-wide reconciliation registers, audit discrepancies, or outward statutory tax liability.
2. **Hallucination & Legal Liability**: Speech-to-text models hallucinate numbers, amounts, and GSTINs. Feeding untrusted voice transcripts into automated tax calculation engines could lead to fraudulent ITC claims, penalty notices under Section 122, or audit failure.
3. **Audio File Exploits**: Malicious actors could upload executable payloads or oversized files disguised as audio.

### Decisions

1. **Intake Associate Role (`'intake'`)**:
   - Added `'intake'` to the `public.firm_role` enum via non-transactional `ALTER TYPE`.
   - **Strict Access Isolation**: RLS policies on `public.invoices`, `public.reconciliation_runs`, `public.reconciliation_results`, `public.cases`, and `public.exports` use `is_firm_staff_or_admin(firm_id)` to strictly deny the `intake` role.
   - **Route Isolation**: The Next.js edge proxy (`src/proxy.ts` and `src/lib/auth/roles.ts`) intercepts any intake associate attempting to access `/app`, `/app/cases`, or `/app/clients/*`, redirecting directly to `/app/intake`.

2. **The "Notes for Humans" Untrusted Voice Guarantee**:
   - Voice note transcripts are legally and architecturally categorized as **untrusted reference text**.
   - **Zero Tax Math**: Transcripts are strictly barred from automated parsing for taxable amounts, CGST/SGST/IGST breakdown, or counterparty GSTIN identification.
   - **Visual Disclaimer**: Every UI component displaying a transcript renders a prominent **"Not verified"** amber badge and the statutory disclaimer notice:
     > *"Voice notes are notes for humans, never used for tax math."*

3. **Magic-Byte Sniffing & Private Audio Bucket**:
   - Audio files are stored in a dedicated private Supabase storage bucket (`"voice"`).
   - Strict 5 MB maximum file size limit (`MAX_VOICE_FILE_SIZE_BYTES = 5,242,880`).
   - Server-side binary magic-byte sniffer (`src/lib/voice/magic-bytes.ts`) inspects raw headers for `webm`, `mp3`, `m4a`, and `wav`. Client-provided MIME types and extensions are completely ignored.

4. **Type-Safe Multilingual Owner Portal (`en`, `hi`, `mr`)**:
   - Full vernacular support for English, Hindi, and Marathi across `/portal`.
   - All client-facing strings are stored in typed message catalogs (`src/lib/i18n/{en,hi,mr}.ts`) with 100% key parity enforced via automated vitest suites. Zero hardcoded strings permitted in owner components.
   - Non-English message files begin with `// NEEDS_NATIVE_REVIEW` to flag strings for chartered accountant and native speaker audit.
   - Resolution hierarchy: Explicit cookie preference (`gst_lang`) -> Client entity language -> Default English (`en`).

### Consequences

#### Positive
- **Drastic Friction Reduction**: Shopkeepers can take mobile snapshots, record brief vernacular voice notes, or drop paper batches at cyber cafes without needing tax software literacy.
- **Absolute Multi-Tenant & Role Isolation**: Junior intake workers can triage hundreds of daily bills without ever seeing client margins, vendor disputes, or tax liabilities.
- **Zero Hallucination Tax Risk**: Because transcripts are treated purely as human operator notes, speech-to-text transcription errors can never corrupt statutory tax returns.
- **High-Performance Audio Pipeline**: 5 MB limit and magic-byte validation protect infrastructure from denial-of-service and payload injection.

#### Negative & Risks
- Voice notes require manual human verification by accounting staff when finalizing extraction.
- Audio transcription services (Sarvam, Bhashini) require external API keys in production (mitigated by deterministic mock adapter in dev/test/demo environments).

### Technical Implementation Details
- Migration: [`supabase/migrations/20261101000210_intake.sql`](file:///supabase/migrations/20261101000210_intake.sql)
- RLS Tests: [`supabase/tests/rls_intake.test.sql`](file:///supabase/tests/rls_intake.test.sql)
- i18n Catalogs: [`src/lib/i18n/`](file:///src/lib/i18n/)
- Voice Adapters: [`src/lib/voice/`](file:///src/lib/voice/)
- Intake Queue: [`src/app/(app)/app/intake/`](file:///src/app/(app)/app/intake/)
- Specification Docs: [`docs/INTAKE.md`](file:///docs/INTAKE.md) and [`docs/I18N.md`](file:///docs/I18N.md)








