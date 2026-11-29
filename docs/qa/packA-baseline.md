# Fix Pack A — Step 0 Baseline

**Date:** 2026-11-12  
**Command Checked:** `docker info` / `supabase db reset`  
**Status:** **NOT RUN (Docker unavailable)**

## Reason
`docker` is not installed / available on the host (`CommandNotFoundException` in PowerShell). Local Supabase PostgreSQL daemon (`127.0.0.1:54321`/`54322`) cannot start without Docker/Podman, so `supabase db reset` was **NOT RUN** before Step 1.

## Migration Baseline on Disk
The latest existing migrations on disk (`supabase/migrations/`):
- `20261101000140_security_fixes.sql`
- `20261101000150_review.sql`
- `20261101000160_rules_import.sql`
- `20261101000170_reconciliation.sql`

Pack A adds:
- `20261101000175_recon_fixes.sql` (Lane A)
- `20261101000176_extraction_fixes.sql` (Lane H)
- `20261101000177_review_fixes.sql` (Lane I)
- `20261101000178_invite_fixes.sql` (Lane K)
- Plus storage bucket `'imports'` migration if needed in Lane J (`20261101000179_imports_bucket.sql`).
