-- =============================================================================
-- THE FUEL BOX (TFB) — Client Self-Service Password Change (Old Password Check)
-- Run this migration in your Supabase SQL Editor (Project: xzwlvytenvpzhpmiavuz).
-- Safe & idempotent: does NOT alter or delete any existing data.
-- =============================================================================

create or replace function public.client_portal_change_password(
  p_token text,
  p_old_password text,
  p_new_password text
)
returns timestamptz
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_sess record;
  v_client record;
  v_old text := trim(coalesce(p_old_password, ''));
  v_new text := trim(coalesce(p_new_password, ''));
  v_now timestamptz := now();
begin
  select s.* into v_sess
  from public.client_portal_sessions s
  where s.token = trim(coalesce(p_token, ''))
    and s.expires_at > now()
  limit 1;

  if not found then
    raise exception 'SESSION_EXPIRED';
  end if;

  if v_old = '' then
    raise exception 'Please enter your current password.';
  end if;

  if length(v_new) < 4 then
    raise exception 'New password must be at least 4 characters.';
  end if;

  select id, code, name, status, portal_password_hash
  into v_client
  from public.clients
  where id = v_sess.client_id
  limit 1;

  if not found or v_client.status <> 'active' then
    delete from public.client_portal_sessions where token = v_sess.token;
    raise exception 'INACTIVE_CLIENT';
  end if;

  if v_client.portal_password_hash is null or v_client.portal_password_hash = '' then
    raise exception 'Portal password is not configured yet. Please contact The FuelBox Admin.';
  end if;

  if crypt(v_old, v_client.portal_password_hash) <> v_client.portal_password_hash then
    raise exception 'Current password is incorrect.';
  end if;

  if v_old = v_new then
    raise exception 'New password must be different from your current password.';
  end if;

  update public.clients
  set portal_password_hash = crypt(v_new, gen_salt('bf')),
      portal_password_updated_at = v_now
  where id = v_client.id;

  -- Invalidate any other active portal sessions on other devices, keep current session
  delete from public.client_portal_sessions
  where client_id = v_client.id
    and token <> v_sess.token;

  insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
  values (
    v_client.id,
    v_client.code,
    'Client Portal',
    'Changed Portal Password',
    'client',
    v_client.id::text,
    'Client updated portal password via old password verification'
  );

  return v_now;
end;
$$;

grant execute on function public.client_portal_change_password(text, text, text) to anon, authenticated;
