--
-- FAKE DATA FOR LOCAL TESTING ONLY - NOT REAL ENTITIES OR TAX DATA
-- Generated deterministically from supabase/fixtures/fake-dev-users.json, supabase/fixtures/fake-tenants.json, and rules/*.json
-- Re-generate fixtures with: node scripts/seed-fixtures.mjs --output supabase/seed.sql
-- Statutory rules section generated from rules/*.json via `node scripts/seed-rules.mjs --sql` (keeps verified_by_ca = false).
-- Re-sync statutory rules section with: node scripts/seed-rules.mjs --sync-seed-sql
--
BEGIN;

-- 0. Ensure canonical mock auth users & email identities exist when auth schema is present
DO $$
DECLARE
  v_has_auth_users boolean;
  v_has_full_gotrue boolean;
  v_has_identities boolean;
  v_has_provider_id boolean;
  v_crypt_fn text := NULL;
  v_gensalt_fn text := NULL;
  v_pw_hash text;
  v_user record;
BEGIN
  SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') INTO v_has_auth_users;
  IF NOT v_has_auth_users THEN
    RETURN;
  END IF;

  SELECT (
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'instance_id') AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'encrypted_password') AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'email_confirmed_at') AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'confirmation_token') AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'recovery_token') AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'email_change_token_new') AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'email_change')
  ) INTO v_has_full_gotrue;

  IF to_regprocedure('extensions.crypt(text,text)') IS NOT NULL AND to_regprocedure('extensions.gen_salt(text,integer)') IS NOT NULL THEN
    v_crypt_fn := 'extensions.crypt';
    v_gensalt_fn := 'extensions.gen_salt';
  ELSIF to_regprocedure('public.crypt(text,text)') IS NOT NULL AND to_regprocedure('public.gen_salt(text,integer)') IS NOT NULL THEN
    v_crypt_fn := 'public.crypt';
    v_gensalt_fn := 'public.gen_salt';
  ELSIF to_regprocedure('crypt(text,text)') IS NOT NULL AND to_regprocedure('gen_salt(text,integer)') IS NOT NULL THEN
    v_crypt_fn := 'crypt';
    v_gensalt_fn := 'gen_salt';
  END IF;

  SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'identities') INTO v_has_identities;
  SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'identities' AND column_name = 'provider_id') INTO v_has_provider_id;

  FOR v_user IN
    SELECT * FROM (
      VALUES
          ('00000000-0000-4000-8000-000000000001'::uuid, 'ca_admin@fake-test.local', 'Rajesh Sharma (CA Firm Admin) [FAKE]', 'admin', 'FakePassword123!'),
          ('00000000-0000-4000-8000-000000000002'::uuid, 'ca_staff@fake-test.local', 'Pooja Verma (CA Firm Staff) [FAKE]', 'staff', 'FakePassword123!'),
          ('00000000-0000-4000-8000-000000000003'::uuid, 'ca_admin_2@fake-test.local', 'Vikram Desai (Second CA Firm Admin) [FAKE]', 'admin', 'FakePassword123!'),
          ('00000000-0000-4000-8000-000000000011'::uuid, 'shop_owner@fake-test.local', 'Ganesh Patel (SME Shop Owner) [FAKE]', 'owner', 'FakePassword123!'),
          ('00000000-0000-4000-8000-000000000012'::uuid, 'shop_owner_2@fake-test.local', 'Suresh Kulkarni (SME Shop Owner 2) [FAKE]', 'owner', 'FakePassword123!'),
          ('00000000-0000-4000-8000-000000000013'::uuid, 'shop_owner_3@fake-test.local', 'Ramesh Nair (SME Shop Owner 3) [FAKE]', 'owner', 'FakePassword123!'),
          ('00000000-0000-4000-8000-000000000099'::uuid, 'no_access@fake-test.local', 'Unaffiliated User [FAKE]', 'unaffiliated', 'FakePassword123!')
    ) AS t(id, email, display_name, fixture_role, password)
  LOOP
    v_pw_hash := NULL;
    IF v_crypt_fn IS NOT NULL AND v_gensalt_fn IS NOT NULL THEN
      EXECUTE format('SELECT %s($1::text, %s(''bf''::text, 10))', v_crypt_fn, v_gensalt_fn)
        INTO v_pw_hash
        USING v_user.password;
    END IF;

    IF v_has_full_gotrue THEN
      EXECUTE $sql$
        INSERT INTO auth.users (
          instance_id,
          id,
          aud,
          role,
          email,
          encrypted_password,
          email_confirmed_at,
          confirmation_token,
          recovery_token,
          email_change_token_new,
          email_change,
          raw_app_meta_data,
          raw_user_meta_data,
          created_at,
          updated_at
        ) VALUES (
          '00000000-0000-0000-0000-000000000000'::uuid,
          $1,
          'authenticated',
          'authenticated',
          $2,
          COALESCE($3, ''),
          now(),
          '',
          '',
          '',
          '',
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object(
            'sub', $1::text,
            'email', $2,
            'email_verified', true,
            'phone_verified', false,
            'full_name', $4,
            'displayName', $4,
            'fixture_role', $5
          ),
          now(),
          now()
        )
        ON CONFLICT (id) DO UPDATE SET
          email = EXCLUDED.email,
          encrypted_password = COALESCE(NULLIF(EXCLUDED.encrypted_password, ''), auth.users.encrypted_password),
          email_confirmed_at = COALESCE(auth.users.email_confirmed_at, EXCLUDED.email_confirmed_at),
          confirmation_token = COALESCE(auth.users.confirmation_token, ''),
          recovery_token = COALESCE(auth.users.recovery_token, ''),
          email_change_token_new = COALESCE(auth.users.email_change_token_new, ''),
          email_change = COALESCE(auth.users.email_change, ''),
          raw_app_meta_data = EXCLUDED.raw_app_meta_data,
          raw_user_meta_data = EXCLUDED.raw_user_meta_data,
          updated_at = now()
      $sql$ USING v_user.id, v_user.email, v_pw_hash, v_user.display_name, v_user.fixture_role;
    ELSE
      EXECUTE $sql$
        INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        VALUES (
          $1,
          'authenticated',
          'authenticated',
          $2,
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('full_name', $3, 'displayName', $3, 'fixture_role', $4),
          now(),
          now()
        )
        ON CONFLICT (id) DO UPDATE SET
          email = EXCLUDED.email,
          raw_app_meta_data = EXCLUDED.raw_app_meta_data,
          raw_user_meta_data = EXCLUDED.raw_user_meta_data,
          updated_at = now()
      $sql$ USING v_user.id, v_user.email, v_user.display_name, v_user.fixture_role;
    END IF;

    IF v_has_identities AND v_has_provider_id THEN
      EXECUTE $sql$
        INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        VALUES (
          gen_random_uuid(),
          $1,
          $1::text,
          jsonb_build_object('sub', $1::text, 'email', $2, 'email_verified', true, 'phone_verified', false),
          'email',
          now(),
          now(),
          now()
        )
        ON CONFLICT (provider_id, provider) DO NOTHING
      $sql$ USING v_user.id, v_user.email;
    END IF;
  END LOOP;
END $$;

-- 1. Insert Firms & Firm Members
INSERT INTO public.firms (id, name, created_by) VALUES ('11111111-1111-4111-8111-111111111111', 'Acme Tax Consultants [FAKE]', '00000000-0000-4000-8000-000000000001') ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, created_by = EXCLUDED.created_by, deleted_at = NULL;
INSERT INTO public.firm_members (firm_id, user_id, role) VALUES ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-000000000001', 'admin') ON CONFLICT (firm_id, user_id) DO UPDATE SET role = EXCLUDED.role, deleted_at = NULL;
INSERT INTO public.firm_members (firm_id, user_id, role) VALUES ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-000000000002', 'staff') ON CONFLICT (firm_id, user_id) DO UPDATE SET role = EXCLUDED.role, deleted_at = NULL;
INSERT INTO public.firms (id, name, created_by) VALUES ('22222222-2222-4222-8222-222222222222', 'Apex Accounting [FAKE]', '00000000-0000-4000-8000-000000000003') ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, created_by = EXCLUDED.created_by, deleted_at = NULL;
INSERT INTO public.firm_members (firm_id, user_id, role) VALUES ('22222222-2222-4222-8222-222222222222', '00000000-0000-4000-8000-000000000003', 'admin') ON CONFLICT (firm_id, user_id) DO UPDATE SET role = EXCLUDED.role, deleted_at = NULL;

-- 2. Insert Clients & Client Access
INSERT INTO public.clients (id, firm_id, legal_name, trade_name, gstin, state_code, scheme, aato_band, fy_start_month, language, sells_exempt, sells_taxable) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Shree Ganesh Stationery & Xerox [FAKE]', 'Ganesh Stationery [FAKE]', '27AAAAA0000A1Z5', '27', 'regular', 'below_40l', 4, 'en', FALSE, TRUE) ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, legal_name = EXCLUDED.legal_name, trade_name = EXCLUDED.trade_name, gstin = EXCLUDED.gstin, state_code = EXCLUDED.state_code, scheme = EXCLUDED.scheme, aato_band = EXCLUDED.aato_band, fy_start_month = EXCLUDED.fy_start_month, language = EXCLUDED.language, sells_exempt = EXCLUDED.sells_exempt, sells_taxable = EXCLUDED.sells_taxable;
INSERT INTO public.client_access (firm_id, client_id, user_id, role) VALUES ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-4000-8000-000000000011', 'owner') ON CONFLICT (client_id, user_id) DO UPDATE SET firm_id = EXCLUDED.firm_id, role = EXCLUDED.role, deleted_at = NULL;
INSERT INTO public.clients (id, firm_id, legal_name, trade_name, gstin, state_code, scheme, aato_band, fy_start_month, language, sells_exempt, sells_taxable) VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'Vidyarthi Book Depot & General Store [FAKE]', 'Vidyarthi Books [FAKE]', '27BBBBB1111B1Z3', '27', 'composition', '40l_to_1_5cr', 4, 'mr', TRUE, TRUE) ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, legal_name = EXCLUDED.legal_name, trade_name = EXCLUDED.trade_name, gstin = EXCLUDED.gstin, state_code = EXCLUDED.state_code, scheme = EXCLUDED.scheme, aato_band = EXCLUDED.aato_band, fy_start_month = EXCLUDED.fy_start_month, language = EXCLUDED.language, sells_exempt = EXCLUDED.sells_exempt, sells_taxable = EXCLUDED.sells_taxable;
INSERT INTO public.client_access (firm_id, client_id, user_id, role) VALUES ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '00000000-0000-4000-8000-000000000012', 'owner') ON CONFLICT (client_id, user_id) DO UPDATE SET firm_id = EXCLUDED.firm_id, role = EXCLUDED.role, deleted_at = NULL;
INSERT INTO public.clients (id, firm_id, legal_name, trade_name, gstin, state_code, scheme, aato_band, fy_start_month, language, sells_exempt, sells_taxable) VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222', 'Sai Krupa Kirana & Provisions [FAKE]', 'Sai Krupa Stores [FAKE]', '24CCCCC2222C1Z1', '24', 'qrmp', '40l_to_1_5cr', 4, 'hi', TRUE, TRUE) ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, legal_name = EXCLUDED.legal_name, trade_name = EXCLUDED.trade_name, gstin = EXCLUDED.gstin, state_code = EXCLUDED.state_code, scheme = EXCLUDED.scheme, aato_band = EXCLUDED.aato_band, fy_start_month = EXCLUDED.fy_start_month, language = EXCLUDED.language, sells_exempt = EXCLUDED.sells_exempt, sells_taxable = EXCLUDED.sells_taxable;
INSERT INTO public.client_access (firm_id, client_id, user_id, role) VALUES ('22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '00000000-0000-4000-8000-000000000013', 'owner') ON CONFLICT (client_id, user_id) DO UPDATE SET firm_id = EXCLUDED.firm_id, role = EXCLUDED.role, deleted_at = NULL;

-- 3. Insert Suppliers
INSERT INTO public.suppliers (id, firm_id, client_id, gstin, name, filing_status, last_checked_at, notes) VALUES ('33333333-3333-4333-8333-333333333331', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '27SUPPL1111S1Z8', 'National Paper Mills Ltd [FAKE]', 'filed', '2026-10-15T10:30:00Z', 'Wholesale paper and print supplies [FAKE]') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, gstin = EXCLUDED.gstin, name = EXCLUDED.name, filing_status = EXCLUDED.filing_status, last_checked_at = EXCLUDED.last_checked_at, notes = EXCLUDED.notes;
INSERT INTO public.suppliers (id, firm_id, client_id, gstin, name, filing_status, last_checked_at, notes) VALUES ('33333333-3333-4333-8333-333333333332', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '27SUPPL2222S1Z6', 'Hindustan Pens & Plastics [FAKE]', 'filed', '2026-10-14T11:00:00Z', 'Writing instruments and stationery vendor [FAKE]') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, gstin = EXCLUDED.gstin, name = EXCLUDED.name, filing_status = EXCLUDED.filing_status, last_checked_at = EXCLUDED.last_checked_at, notes = EXCLUDED.notes;
INSERT INTO public.suppliers (id, firm_id, client_id, gstin, name, filing_status, last_checked_at, notes) VALUES ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '24SUPPL3333S1Z4', 'Gujarat FMCG Distributors [FAKE]', 'filed', '2026-10-16T09:15:00Z', 'Wholesale packaged goods distributor [FAKE]') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, gstin = EXCLUDED.gstin, name = EXCLUDED.name, filing_status = EXCLUDED.filing_status, last_checked_at = EXCLUDED.last_checked_at, notes = EXCLUDED.notes;

-- 4. Insert Documents
INSERT INTO public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, uploaded_by, period_fp) VALUES ('44444444-4444-4444-8444-444444444441', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'purchase_bill', 'clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/purchases/fake_bill_oct_01.pdf', 'paper_supplies_oct2026_fake.pdf', 'application/pdf', 145230, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'done', '00000000-0000-4000-8000-000000000001', '102026') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, kind = EXCLUDED.kind, storage_path = EXCLUDED.storage_path, original_name = EXCLUDED.original_name, mime_type = EXCLUDED.mime_type, size_bytes = EXCLUDED.size_bytes, sha256 = EXCLUDED.sha256, status = EXCLUDED.status, uploaded_by = EXCLUDED.uploaded_by, period_fp = EXCLUDED.period_fp;
INSERT INTO public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, uploaded_by, period_fp) VALUES ('44444444-4444-4444-8444-444444444442', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'gstr2b_file', 'clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/gstr2b/gstr2b_102026_fake.json', 'GSTR2B_27AAAAA0000A1Z5_102026_fake.json', 'application/json', 48200, '1111111122222222333333334444444455555555666666667777777788888888', 'done', '00000000-0000-4000-8000-000000000001', '102026') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, kind = EXCLUDED.kind, storage_path = EXCLUDED.storage_path, original_name = EXCLUDED.original_name, mime_type = EXCLUDED.mime_type, size_bytes = EXCLUDED.size_bytes, sha256 = EXCLUDED.sha256, status = EXCLUDED.status, uploaded_by = EXCLUDED.uploaded_by, period_fp = EXCLUDED.period_fp;
INSERT INTO public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, uploaded_by, period_fp) VALUES ('44444444-4444-4444-8444-444444444443', '22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'sales_file', 'clients/cccccccc-cccc-4ccc-8ccc-cccccccccccc/sales/sales_register_fake.csv', 'daily_sales_oct2026_fake.csv', 'text/csv', 12450, 'aaaaaaaa11111111bbbbbbbb22222222cccccccc33333333dddddddd44444444', 'done', '00000000-0000-4000-8000-000000000003', '102026') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, kind = EXCLUDED.kind, storage_path = EXCLUDED.storage_path, original_name = EXCLUDED.original_name, mime_type = EXCLUDED.mime_type, size_bytes = EXCLUDED.size_bytes, sha256 = EXCLUDED.sha256, status = EXCLUDED.status, uploaded_by = EXCLUDED.uploaded_by, period_fp = EXCLUDED.period_fp;

-- 5. Insert Invoices
INSERT INTO public.invoices (id, firm_id, client_id, supplier_id, document_id, invoice_no, invoice_no_norm, invoice_date, place_of_supply, taxable_value, cgst, sgst, igst, cess, round_off, total, status, source, itc_state, period_fp) VALUES ('55555555-5555-4555-8555-555555555551', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333331', '44444444-4444-4444-8444-444444444441', 'NPM/26-27/0412 [FAKE]', 'NPM26270412', '2026-10-05', '27', 12000, 1080, 1080, 0, 0, 0, 14160, 'approved', 'extracted', 'eligible', '102026') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, supplier_id = EXCLUDED.supplier_id, document_id = EXCLUDED.document_id, invoice_no = EXCLUDED.invoice_no, invoice_no_norm = EXCLUDED.invoice_no_norm, invoice_date = EXCLUDED.invoice_date, place_of_supply = EXCLUDED.place_of_supply, taxable_value = EXCLUDED.taxable_value, cgst = EXCLUDED.cgst, sgst = EXCLUDED.sgst, igst = EXCLUDED.igst, cess = EXCLUDED.cess, round_off = EXCLUDED.round_off, total = EXCLUDED.total, status = EXCLUDED.status, source = EXCLUDED.source, itc_state = EXCLUDED.itc_state, period_fp = EXCLUDED.period_fp;
INSERT INTO public.invoices (id, firm_id, client_id, supplier_id, document_id, invoice_no, invoice_no_norm, invoice_date, place_of_supply, taxable_value, cgst, sgst, igst, cess, round_off, total, status, source, itc_state, period_fp) VALUES ('55555555-5555-4555-8555-555555555552', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333332', NULL, 'HPP/OCT/0089 [FAKE]', 'HPPOCT0089', '2026-10-12', '27', 5500, 495, 495, 0, 0, 0, 6490, 'draft', 'manual', 'eligible', '102026') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, supplier_id = EXCLUDED.supplier_id, document_id = EXCLUDED.document_id, invoice_no = EXCLUDED.invoice_no, invoice_no_norm = EXCLUDED.invoice_no_norm, invoice_date = EXCLUDED.invoice_date, place_of_supply = EXCLUDED.place_of_supply, taxable_value = EXCLUDED.taxable_value, cgst = EXCLUDED.cgst, sgst = EXCLUDED.sgst, igst = EXCLUDED.igst, cess = EXCLUDED.cess, round_off = EXCLUDED.round_off, total = EXCLUDED.total, status = EXCLUDED.status, source = EXCLUDED.source, itc_state = EXCLUDED.itc_state, period_fp = EXCLUDED.period_fp;
INSERT INTO public.invoices (id, firm_id, client_id, supplier_id, document_id, invoice_no, invoice_no_norm, invoice_date, place_of_supply, taxable_value, cgst, sgst, igst, cess, round_off, total, status, source, itc_state, period_fp) VALUES ('55555555-5555-4555-8555-555555555553', '22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', NULL, 'GFD-INV-782 [FAKE]', 'GFDINV782', '2026-10-18', '24', 25000, 1250, 1250, 0, 0, 0, 27500, 'needs_review', 'imported', 'pending', '102026') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, supplier_id = EXCLUDED.supplier_id, document_id = EXCLUDED.document_id, invoice_no = EXCLUDED.invoice_no, invoice_no_norm = EXCLUDED.invoice_no_norm, invoice_date = EXCLUDED.invoice_date, place_of_supply = EXCLUDED.place_of_supply, taxable_value = EXCLUDED.taxable_value, cgst = EXCLUDED.cgst, sgst = EXCLUDED.sgst, igst = EXCLUDED.igst, cess = EXCLUDED.cess, round_off = EXCLUDED.round_off, total = EXCLUDED.total, status = EXCLUDED.status, source = EXCLUDED.source, itc_state = EXCLUDED.itc_state, period_fp = EXCLUDED.period_fp;

-- 6. Insert Sales Entries
INSERT INTO public.sales_entries (id, firm_id, client_id, entry_date, cash_total, upi_total, taxable_sales, exempt_sales, source, document_id) VALUES ('66666666-6666-4666-8666-666666666661', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-10-01', 3400, 5200, 7500, 1100, 'manual', NULL) ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, entry_date = EXCLUDED.entry_date, cash_total = EXCLUDED.cash_total, upi_total = EXCLUDED.upi_total, taxable_sales = EXCLUDED.taxable_sales, exempt_sales = EXCLUDED.exempt_sales, source = EXCLUDED.source, document_id = EXCLUDED.document_id;
INSERT INTO public.sales_entries (id, firm_id, client_id, entry_date, cash_total, upi_total, taxable_sales, exempt_sales, source, document_id) VALUES ('66666666-6666-4666-8666-666666666662', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-10-02', 4100, 6800, 9400, 1500, 'manual', NULL) ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, entry_date = EXCLUDED.entry_date, cash_total = EXCLUDED.cash_total, upi_total = EXCLUDED.upi_total, taxable_sales = EXCLUDED.taxable_sales, exempt_sales = EXCLUDED.exempt_sales, source = EXCLUDED.source, document_id = EXCLUDED.document_id;
INSERT INTO public.sales_entries (id, firm_id, client_id, entry_date, cash_total, upi_total, taxable_sales, exempt_sales, source, document_id) VALUES ('66666666-6666-4666-8666-666666666663', '22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-10-01', 12000, 18500, 26000, 4500, 'csv', '44444444-4444-4444-8444-444444444443') ON CONFLICT (id) DO UPDATE SET firm_id = EXCLUDED.firm_id, client_id = EXCLUDED.client_id, entry_date = EXCLUDED.entry_date, cash_total = EXCLUDED.cash_total, upi_total = EXCLUDED.upi_total, taxable_sales = EXCLUDED.taxable_sales, exempt_sales = EXCLUDED.exempt_sales, source = EXCLUDED.source, document_id = EXCLUDED.document_id;


-- 7. Seed Statutory GST Rules & Parameters (from rules/*.json via `node scripts/seed-rules.mjs --sql`, keeping verified_by_ca = false)
-- BEGIN GENERATED RULES SEED (scripts/seed-rules.mjs)
-- =============================================================================
-- Seed: rule_params (idempotent upsert on (key, effective_from))
-- =============================================================================
INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'ims_deemed_acceptance_day',
  '14'::jsonb,
  '2024-10-14'::date,
  NULL::date,
  'RULE-10: GSTN IMS Advisory & CGST Rule 60(7)',
  'CGST Rule 60(7) / GSTN IMS Advisory (Oct/Nov 2024)',
  'Invoices with no action in IMS are treated as accepted when GSTR-2B is generated on the 14th of the month.',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'pending_cap_periods',
  '1'::jsonb,
  '2024-10-14'::date,
  NULL::date,
  'RULE-11: GSTN IMS Advisory & FAQs for Monthly filers',
  'GSTN IMS Advisory & FAQ No. 18 (Oct 2024)',
  'Pending status in IMS is capped at one tax period for credit notes and amendments. Cannot be deferred indefinitely.',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'pending_cap_periods_qrmp',
  '1'::jsonb,
  '2024-10-14'::date,
  NULL::date,
  'RULE-11: GSTN IMS Advisory & FAQs for QRMP filers',
  'GSTN IMS Advisory & FAQ No. 19 (Oct 2024)',
  'Pending status in IMS is capped at one quarter for QRMP filers for credit notes and amendments.',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'plausible_rate_list',
  '[0,0.25,3,5,12,18,28,40]'::jsonb,
  '2017-07-01'::date,
  NULL::date,
  'RULE-04: Section 9 CGST Act tariff slabs',
  'Section 9 CGST Act, 2017 (GST rate brackets 0%, 0.25%, 3%, 5%, 12%, 18%, 28%, and 40% provisional/cess slab)',
  'Statutory GST tariff rates recognized across Indian goods and service schedules, including 0.25% (rough diamonds/precious stones), 3% (gold/bullion), and 40% (provisional luxury/cess bracket).',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'rule_37_days',
  '180'::jsonb,
  '2017-07-01'::date,
  NULL::date,
  'RULE-06: Second proviso to Section 16(2) & Rule 37 CGST Rules',
  'Second Proviso to Section 16(2) CGST Act & Rule 37 CGST Rules',
  'Recipient must reverse availed ITC with interest under Section 50 if payment is not made to supplier within 180 days.',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'section_43bh_days',
  '{"without_agreement":15,"with_agreement":45}'::jsonb,
  '2024-04-01'::date,
  NULL::date,
  'RULE-13: Section 43B(h) Income Tax Act, 1961 & Section 15 MSMED Act, 2006',
  'Section 43B(h) Income Tax Act & Section 15 MSMED Act',
  'Disallowance of expense deduction for dues to micro/small enterprises unpaid within 15 days (no agreement) or 45 days (with agreement).',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'amount_tolerance',
  '1'::jsonb,
  '2017-07-01'::date,
  NULL::date,
  'RULE-14: CBIC Circular No. 64/38/2018-GST & Section 170 CGST Act',
  'Section 170 CGST Act (Rounding off of tax) & Circular 64/38/2018-GST',
  'Statutory rupee tolerance for rounding differences between inward books and GSTR-2B reporting (+/- Rs 1.00).',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  'invoice_number_tolerances',
  '{"ignore_special_chars":true,"ignore_leading_zeros":true,"max_edit_distance":2}'::jsonb,
  '2017-07-01'::date,
  NULL::date,
  'RULE-14: CBIC Circular No. 64/38/2018-GST Paragraph 5',
  'Circular 64/38/2018-GST Para 5 (Minor invoice number typographical variation)',
  'Multi-pass matching parameters ignoring punctuation separators, leading zeros, and allowing up to Levenshtein distance 2.',
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();

-- =============================================================================
-- Seed: gst_rate_rules (idempotent update + WHERE NOT EXISTS insert)
-- =============================================================================
UPDATE public.gst_rate_rules
SET
  rate = 0::numeric(5,2),
  effective_to = NULL::date,
  rule_key = 'stationery_books'::text,
  source_ref = 'RULE-04: Notification No. 02/2017-Central Tax (Rate) Entry 119'::text,
  citation = 'Notification No. 02/2017-CT (Rate) Entry 119 (HSN 4901 Printed books: Nil)'::text,
  description = 'Printed books, brochures, leaflets, and similar printed matter: Nil rate.'::text,
  notes = 'Fully exempt from GST and e-way bill requirements.'::text,
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = '4901'
  AND description_pattern IS NOT DISTINCT FROM '(printed\s*book|brochure|leaflet|textbook)'
  AND effective_from = '2017-07-01'::date
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  '4901'::text,
  '(printed\s*book|brochure|leaflet|textbook)'::text,
  0::numeric(5,2),
  '2017-07-01'::date,
  NULL::date,
  'stationery_books'::text,
  'RULE-04: Notification No. 02/2017-Central Tax (Rate) Entry 119'::text,
  'Notification No. 02/2017-CT (Rate) Entry 119 (HSN 4901 Printed books: Nil)'::text,
  'Printed books, brochures, leaflets, and similar printed matter: Nil rate.'::text,
  'Fully exempt from GST and e-way bill requirements.'::text,
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = '4901'
    AND g.description_pattern IS NOT DISTINCT FROM '(printed\s*book|brochure|leaflet|textbook)'
    AND g.effective_from = '2017-07-01'::date
    AND g.deleted_at IS NULL
);

UPDATE public.gst_rate_rules
SET
  rate = 12::numeric(5,2),
  effective_to = '2025-09-21'::date,
  rule_key = 'stationery_notebooks_pre_2025'::text,
  source_ref = 'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule II Entry 123'::text,
  citation = 'Notification 01/2017-CT (Rate) Schedule II (HSN 4820 20 00 Exercise books: 12%)'::text,
  description = 'Exercise books, graph books, and laboratory notebooks under HSN 4820 prior to September 2025: 12%.'::text,
  notes = 'Historical rate active from July 2017 until 54th GST Council revision.'::text,
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = '4820'
  AND description_pattern IS NOT DISTINCT FROM '(exercise\s*book|notebook|note\s*book)'
  AND effective_from = '2017-07-01'::date
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  '4820'::text,
  '(exercise\s*book|notebook|note\s*book)'::text,
  12::numeric(5,2),
  '2017-07-01'::date,
  '2025-09-21'::date,
  'stationery_notebooks_pre_2025'::text,
  'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule II Entry 123'::text,
  'Notification 01/2017-CT (Rate) Schedule II (HSN 4820 20 00 Exercise books: 12%)'::text,
  'Exercise books, graph books, and laboratory notebooks under HSN 4820 prior to September 2025: 12%.'::text,
  'Historical rate active from July 2017 until 54th GST Council revision.'::text,
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = '4820'
    AND g.description_pattern IS NOT DISTINCT FROM '(exercise\s*book|notebook|note\s*book)'
    AND g.effective_from = '2017-07-01'::date
    AND g.deleted_at IS NULL
);

UPDATE public.gst_rate_rules
SET
  rate = 0::numeric(5,2),
  effective_to = NULL::date,
  rule_key = 'stationery_notebooks_post_2025'::text,
  source_ref = 'RULE-04: 54th GST Council Meeting recommendations & Notification 09/2025-CT (Rate)'::text,
  citation = 'Notification 09/2025-CT (Rate) (HSN 4820 20 00 Student exercise books: Nil)'::text,
  description = 'Student exercise books and graph notebooks under HSN 4820 exempted from 22-Sep-2025 onwards: Nil.'::text,
  notes = 'Nil rate effective 22-Sep-2025 per GST Council educational relief.'::text,
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = '4820'
  AND description_pattern IS NOT DISTINCT FROM '(exercise\s*book|notebook|note\s*book)'
  AND effective_from = '2025-09-22'::date
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  '4820'::text,
  '(exercise\s*book|notebook|note\s*book)'::text,
  0::numeric(5,2),
  '2025-09-22'::date,
  NULL::date,
  'stationery_notebooks_post_2025'::text,
  'RULE-04: 54th GST Council Meeting recommendations & Notification 09/2025-CT (Rate)'::text,
  'Notification 09/2025-CT (Rate) (HSN 4820 20 00 Student exercise books: Nil)'::text,
  'Student exercise books and graph notebooks under HSN 4820 exempted from 22-Sep-2025 onwards: Nil.'::text,
  'Nil rate effective 22-Sep-2025 per GST Council educational relief.'::text,
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = '4820'
    AND g.description_pattern IS NOT DISTINCT FROM '(exercise\s*book|notebook|note\s*book)'
    AND g.effective_from = '2025-09-22'::date
    AND g.deleted_at IS NULL
);

UPDATE public.gst_rate_rules
SET
  rate = 18::numeric(5,2),
  effective_to = NULL::date,
  rule_key = 'stationery_commercial_registers'::text,
  source_ref = 'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule III Entry 123A'::text,
  citation = 'Notification 01/2017-CT (Rate) Schedule III (HSN 4820 10 00 Registers and diaries: 18%)'::text,
  description = 'Commercial registers, account books, order books, receipt books, and diaries: 18%.'::text,
  notes = 'Standard commercial paper goods remain at 18% regardless of exercise book exemption.'::text,
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = '4820'
  AND description_pattern IS NOT DISTINCT FROM '(register|account\s*book|order\s*book|receipt\s*book|diary|memo\s*pad)'
  AND effective_from = '2017-07-01'::date
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  '4820'::text,
  '(register|account\s*book|order\s*book|receipt\s*book|diary|memo\s*pad)'::text,
  18::numeric(5,2),
  '2017-07-01'::date,
  NULL::date,
  'stationery_commercial_registers'::text,
  'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule III Entry 123A'::text,
  'Notification 01/2017-CT (Rate) Schedule III (HSN 4820 10 00 Registers and diaries: 18%)'::text,
  'Commercial registers, account books, order books, receipt books, and diaries: 18%.'::text,
  'Standard commercial paper goods remain at 18% regardless of exercise book exemption.'::text,
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = '4820'
    AND g.description_pattern IS NOT DISTINCT FROM '(register|account\s*book|order\s*book|receipt\s*book|diary|memo\s*pad)'
    AND g.effective_from = '2017-07-01'::date
    AND g.deleted_at IS NULL
);

UPDATE public.gst_rate_rules
SET
  rate = 18::numeric(5,2),
  effective_to = NULL::date,
  rule_key = 'stationery_pens'::text,
  source_ref = 'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule III Entry 223'::text,
  citation = 'Notification 01/2017-CT (Rate) Schedule III (HSN 9608 Pens: 18%)'::text,
  description = 'Ball point pens, felt tipped pens, markers, fountain pens, and pen refills: 18%.'::text,
  notes = 'Standard stationery pen rate.'::text,
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = '9608'
  AND description_pattern IS NOT DISTINCT FROM '(ball\s*point\s*pen|ball\s*pen|gel\s*pen|fountain\s*pen|marker|refill)'
  AND effective_from = '2017-07-01'::date
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  '9608'::text,
  '(ball\s*point\s*pen|ball\s*pen|gel\s*pen|fountain\s*pen|marker|refill)'::text,
  18::numeric(5,2),
  '2017-07-01'::date,
  NULL::date,
  'stationery_pens'::text,
  'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule III Entry 223'::text,
  'Notification 01/2017-CT (Rate) Schedule III (HSN 9608 Pens: 18%)'::text,
  'Ball point pens, felt tipped pens, markers, fountain pens, and pen refills: 18%.'::text,
  'Standard stationery pen rate.'::text,
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = '9608'
    AND g.description_pattern IS NOT DISTINCT FROM '(ball\s*point\s*pen|ball\s*pen|gel\s*pen|fountain\s*pen|marker|refill)'
    AND g.effective_from = '2017-07-01'::date
    AND g.deleted_at IS NULL
);

UPDATE public.gst_rate_rules
SET
  rate = 12::numeric(5,2),
  effective_to = NULL::date,
  rule_key = 'stationery_pencils'::text,
  source_ref = 'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule II Entry 230'::text,
  citation = 'Notification 01/2017-CT (Rate) Schedule II (HSN 9609 Pencils: 12%)'::text,
  description = 'Pencils, crayons, drawing charcoals, and pastels: 12%.'::text,
  notes = 'Educational drawing instruments rate.'::text,
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = '9609'
  AND description_pattern IS NOT DISTINCT FROM '(pencil|crayons|pastels|drawing\s*charcoal)'
  AND effective_from = '2017-07-01'::date
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  '9609'::text,
  '(pencil|crayons|pastels|drawing\s*charcoal)'::text,
  12::numeric(5,2),
  '2017-07-01'::date,
  NULL::date,
  'stationery_pencils'::text,
  'RULE-04: Notification No. 01/2017-Central Tax (Rate) Schedule II Entry 230'::text,
  'Notification 01/2017-CT (Rate) Schedule II (HSN 9609 Pencils: 12%)'::text,
  'Pencils, crayons, drawing charcoals, and pastels: 12%.'::text,
  'Educational drawing instruments rate.'::text,
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = '9609'
    AND g.description_pattern IS NOT DISTINCT FROM '(pencil|crayons|pastels|drawing\s*charcoal)'
    AND g.effective_from = '2017-07-01'::date
    AND g.deleted_at IS NULL
);
-- END GENERATED RULES SEED (scripts/seed-rules.mjs)

COMMIT;
