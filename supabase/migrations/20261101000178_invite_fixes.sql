-- Migration 178: Client Invite Acceptance Hardening
-- Hardens public.accept_client_invite(text) to normalize token casing/whitespace
-- consistently with peek_client_invite(text), enforce active client & firm checks
-- (c.deleted_at IS NULL AND f.deleted_at IS NULL) under row lock (FOR UPDATE OF ci),
-- and preserve strict authenticated-only EXECUTE privileges.
-- Note: public.client_invites (migration 100) does not store an invited_email column.

create or replace function public.accept_client_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_invite record;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_token is null or trim(p_token) = '' then
    raise exception 'Invalid or expired invite token';
  end if;

  v_hash := encode(extensions.digest(lower(trim(p_token)), 'sha256'), 'hex');

  select ci.id, ci.firm_id, ci.client_id
  into v_invite
  from public.client_invites ci
  join public.clients c on c.id = ci.client_id and c.firm_id = ci.firm_id
  join public.firms f on f.id = ci.firm_id
  where ci.token_hash = v_hash
    and ci.expires_at > clock_timestamp()
    and ci.accepted_at is null
    and ci.deleted_at is null
    and c.deleted_at is null
    and f.deleted_at is null
  for update of ci;

  if not found then
    raise exception 'Invalid or expired invite token';
  end if;

  insert into public.client_access (firm_id, client_id, user_id, role)
  values (v_invite.firm_id, v_invite.client_id, auth.uid(), 'owner')
  on conflict (client_id, user_id) do update
  set firm_id = excluded.firm_id,
      role = 'owner',
      deleted_at = null;

  update public.client_invites
  set accepted_by = auth.uid(),
      accepted_at = clock_timestamp()
  where id = v_invite.id;

  return v_invite.client_id;
end;
$$;

comment on function public.accept_client_invite(text) is
  'Accepts an active single-use client invite for an active client and firm, granting owner client_access to auth.uid().';

revoke all on function public.accept_client_invite(text) from public, anon, authenticated, service_role;
grant execute on function public.accept_client_invite(text) to authenticated;
