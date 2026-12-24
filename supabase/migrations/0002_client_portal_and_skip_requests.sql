-- =============================================================================
-- THE FUEL BOX (TFB) — Client Portal Auth, Privacy & Two-Way Verified Skip Sync
-- Run this migration in your Supabase SQL Editor (Project: xzwlvytenvpzhpmiavuz).
-- Safe & idempotent: does NOT alter or delete any existing client/finance data.
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Client Diet Preference & Portal Password Columns
alter table public.clients
  add column if not exists diet_preference text not null default 'Non-Veg',
  add column if not exists portal_password_hash text,
  add column if not exists portal_password_updated_at timestamptz;

-- 2. Private Client Portal Sessions Table (No anon SELECT/INSERT RLS; accessed ONLY via SECURITY DEFINER RPCs)
create table if not exists public.client_portal_sessions (
  token text primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

alter table public.client_portal_sessions enable row level security;

-- 3. Two-Way Mutual Skip Verification Table
create table if not exists public.skip_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  skip_date date not null,
  meals text[] not null default array[]::text[],
  initiated_by text not null check (initiated_by in ('client', 'admin')),
  status text not null check (status in ('pending_admin', 'pending_client', 'confirmed', 'rejected')),
  reason text not null default '',
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists skip_requests_client_idx on public.skip_requests(client_id, skip_date);
create index if not exists skip_requests_sub_idx on public.skip_requests(subscription_id, skip_date);

alter table public.skip_requests enable row level security;
drop policy if exists "staff_all" on public.skip_requests;
create policy "staff_all" on public.skip_requests
  for all to authenticated using (true) with check (true);

-- 4. Helper: Sanitize scaled_menu JSON to strip ALL internal financial/cost fields and filler items
create or replace function public.tfb_sanitize_scaled_menu(p_menu jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'day', m->>'day',
          'meal', m->>'meal',
          'mealLabel', coalesce(m->>'mealLabel', initcap(m->>'meal')),
          'title', coalesce(m->>'title', ''),
          'scaledMacros', jsonb_build_object(
            'calories', coalesce((m->'scaledMacros'->>'calories')::numeric, 0),
            'protein', coalesce((m->'scaledMacros'->>'protein')::numeric, 0),
            'carbs', coalesce((m->'scaledMacros'->>'carbs')::numeric, 0),
            'fat', coalesce((m->'scaledMacros'->>'fat')::numeric, 0),
            'fiber', coalesce((m->'scaledMacros'->>'fiber')::numeric, 0)
          ),
          'ingredients', coalesce(
            (
              select jsonb_agg(
                jsonb_build_object(
                  'id', coalesce(ing->>'id', ''),
                  'name', coalesce(ing->>'name', ''),
                  'scaledQty', coalesce((ing->>'scaledQty')::numeric, (ing->>'qty')::numeric, 0),
                  'unit', coalesce(ing->>'unit', 'g'),
                  'rawMaterialKey', ing->>'rawMaterialKey'
                )
              )
              from jsonb_array_elements(coalesce(m->'ingredients', '[]'::jsonb)) as ing
              where coalesce(ing->>'unit', 'g') <> 'included'
                and lower(coalesce(ing->>'name', '')) !~ '(masala|oil|dressing|\(included\)|&\s*others)'
            ),
            '[]'::jsonb
          )
        )
      )
      from jsonb_array_elements(coalesce(p_menu, '[]'::jsonb)) as m
    ),
    '[]'::jsonb
  );
$$;

-- 5. Helper: Apply Confirmed Skip to meal_logs & extend subscription end_date (+1 working day per meal skipped)
create or replace function public.tfb_next_working_day(p_after date, p_schedule text, p_offset int)
returns date
language plpgsql
immutable
as $$
declare
  v_cur date := p_after + 1;
  v_found int := 0;
  v_dow int;
  v_guard int := 0;
begin
  while v_guard < 1000 loop
    v_dow := extract(dow from v_cur)::int; -- 0=Sun..6=Sat
    if v_dow <> 0 and not (v_dow = 6 and p_schedule = 'mon_to_fri') then
      if v_found = p_offset then
        return v_cur;
      end if;
      v_found := v_found + 1;
    end if;
    v_cur := v_cur + 1;
    v_guard := v_guard + 1;
  end loop;
  return p_after;
end;
$$;

create or replace function public.tfb_apply_skip_for_meals(
  p_subscription_id uuid,
  p_skip_date date,
  p_meals text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub record;
  v_meal text;
  v_cf_placeholder_id uuid;
  v_existing_mark record;
  v_existing_cf_count int;
  v_cf_date date;
  v_new_end date;
begin
  select * into v_sub from public.subscriptions where id = p_subscription_id;
  if not found then
    raise exception 'Subscription not found';
  end if;

  foreach v_meal in array coalesce(p_meals, array[]::text[]) loop
    v_meal := lower(trim(v_meal));
    if v_meal not in ('breakfast', 'lunch', 'dinner') then
      continue;
    end if;

    -- Skip if already marked skipped on this date+meal
    select id, status, is_carry_forward
    into v_existing_mark
    from public.meal_logs
    where subscription_id = v_sub.id
      and log_date = p_skip_date
      and meal_type = v_meal
      and status = 'skipped'
    limit 1;

    if found then
      continue;
    end if;

    -- Check carry-forward scheduled placeholder on p_skip_date
    select id into v_cf_placeholder_id
    from public.meal_logs
    where subscription_id = v_sub.id
      and log_date = p_skip_date
      and meal_type = v_meal
      and is_carry_forward = true
      and status = 'scheduled'
    limit 1;

    if v_cf_placeholder_id is not null then
      update public.meal_logs
      set status = 'skipped', action_type = 'skip'
      where id = v_cf_placeholder_id;
    else
      insert into public.meal_logs (
        subscription_id, client_id, log_date, meal_type, status, action_type, is_carry_forward
      )
      values (
        v_sub.id, v_sub.client_id, p_skip_date, v_meal, 'skipped', 'skip', false
      );
    end if;

    select count(*)::int into v_existing_cf_count
    from public.meal_logs
    where subscription_id = v_sub.id
      and is_carry_forward = true
      and meal_type = v_meal;

    v_cf_date := public.tfb_next_working_day(v_sub.base_end_date, v_sub.schedule, v_existing_cf_count);

    insert into public.meal_logs (
      subscription_id, client_id, log_date, meal_type, status, action_type, is_carry_forward
    )
    values (
      v_sub.id, v_sub.client_id, v_cf_date, v_meal, 'scheduled', 'skip', true
    );
  end loop;

  select greatest(
    v_sub.base_end_date,
    coalesce((
      select max(log_date)
      from public.meal_logs
      where subscription_id = v_sub.id and is_carry_forward = true
    ), v_sub.base_end_date)
  ) into v_new_end;

  update public.subscriptions
  set end_date = v_new_end
  where id = v_sub.id;
end;
$$;

-- 6. Admin Staff RPCs (Password Management & Two-Way Skip Sync)
create or replace function public.admin_set_client_portal_password(
  p_client_id uuid,
  p_password text
)
returns timestamptz
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_client record;
  v_now timestamptz := now();
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Unauthorized';
  end if;
  if length(trim(coalesce(p_password, ''))) < 4 then
    raise exception 'Password must be at least 4 characters';
  end if;

  select id, code, name into v_client from public.clients where id = p_client_id;
  if not found then
    raise exception 'Client not found';
  end if;

  update public.clients
  set portal_password_hash = crypt(trim(p_password), gen_salt('bf')),
      portal_password_updated_at = v_now
  where id = p_client_id;

  delete from public.client_portal_sessions where client_id = p_client_id;

  insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
  values (v_client.id, v_client.code, 'Admin', 'Updated Portal Password', 'client', v_client.id::text, 'Password set/changed for ' || v_client.code);

  return v_now;
end;
$$;

create or replace function public.admin_initiate_skip_request(
  p_client_id uuid,
  p_subscription_id uuid,
  p_skip_date date,
  p_meals text[],
  p_reason text default ''
)
returns public.skip_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client record;
  v_existing public.skip_requests;
  v_row public.skip_requests;
  v_norm_meals text[];
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Unauthorized';
  end if;

  select array_agg(distinct lower(trim(m)))
  into v_norm_meals
  from unnest(coalesce(p_meals, array[]::text[])) as m
  where lower(trim(m)) in ('breakfast', 'lunch', 'dinner');

  if coalesce(array_length(v_norm_meals, 1), 0) = 0 then
    raise exception 'Select at least one meal to skip';
  end if;

  select id, code, name into v_client from public.clients where id = p_client_id;
  if not found then
    raise exception 'Client not found';
  end if;

  select * into v_existing
  from public.skip_requests
  where subscription_id = p_subscription_id
    and skip_date = p_skip_date
    and status in ('pending_admin', 'pending_client')
  order by created_at desc
  limit 1;

  if found and v_existing.initiated_by = 'client' and v_existing.status = 'pending_admin' then
    -- Client already requested this skip -> Admin initiating on same date approves mutually!
    update public.skip_requests
    set status = 'confirmed',
        meals = v_norm_meals,
        admin_note = coalesce(p_reason, ''),
        updated_at = now(),
        resolved_at = now()
    where id = v_existing.id
    returning * into v_row;

    perform public.tfb_apply_skip_for_meals(p_subscription_id, p_skip_date, v_norm_meals);
    return v_row;
  elsif found and v_existing.initiated_by = 'admin' and v_existing.status = 'pending_client' then
    update public.skip_requests
    set meals = v_norm_meals,
        reason = coalesce(p_reason, ''),
        updated_at = now()
    where id = v_existing.id
    returning * into v_row;
    return v_row;
  end if;

  insert into public.skip_requests (
    client_id, subscription_id, skip_date, meals, initiated_by, status, reason
  )
  values (
    p_client_id, p_subscription_id, p_skip_date, v_norm_meals, 'admin', 'pending_client', coalesce(p_reason, '')
  )
  returning * into v_row;

  insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
  values (v_client.id, v_client.code, 'Admin', 'Skip Pending Client Confirm', 'skip_request', v_row.id::text, p_skip_date::text || ' · ' || array_to_string(v_norm_meals, ', '));

  return v_row;
end;
$$;

create or replace function public.admin_resolve_skip_request(
  p_request_id uuid,
  p_approve boolean,
  p_note text default ''
)
returns public.skip_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.skip_requests;
  v_client record;
  v_row public.skip_requests;
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Unauthorized';
  end if;

  select * into v_req from public.skip_requests where id = p_request_id;
  if not found then
    raise exception 'Skip request not found';
  end if;
  if v_req.status <> 'pending_admin' then
    raise exception 'Skip request is not waiting for Admin approval';
  end if;

  select id, code into v_client from public.clients where id = v_req.client_id;

  if p_approve then
    update public.skip_requests
    set status = 'confirmed',
        admin_note = coalesce(p_note, ''),
        updated_at = now(),
        resolved_at = now()
    where id = p_request_id
    returning * into v_row;

    perform public.tfb_apply_skip_for_meals(v_req.subscription_id, v_req.skip_date, v_req.meals);

    insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
    values (v_client.id, v_client.code, 'Admin', 'Approved Client Skip', 'skip_request', v_row.id::text, v_req.skip_date::text || ' · ' || array_to_string(v_req.meals, ', '));
  else
    update public.skip_requests
    set status = 'rejected',
        admin_note = coalesce(p_note, ''),
        updated_at = now(),
        resolved_at = now()
    where id = p_request_id
    returning * into v_row;

    insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
    values (v_client.id, v_client.code, 'Admin', 'Rejected Client Skip', 'skip_request', v_row.id::text, v_req.skip_date::text);
  end if;

  return v_row;
end;
$$;

-- 7. Client Website Portal RPCs (Zero internal/financial data exposed)
create or replace function public.client_portal_login(
  p_code text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean_code text := upper(trim(coalesce(p_code, '')));
  v_client record;
  v_token text;
begin
  if v_clean_code = '' or coalesce(p_password, '') = '' then
    raise exception 'Enter your Client ID and password';
  end if;

  select id, code, name, status, portal_password_hash
  into v_client
  from public.clients
  where upper(trim(code)) = v_clean_code
  limit 1;

  if not found then
    raise exception 'Invalid Client ID or password';
  end if;

  if v_client.status <> 'active' then
    raise exception 'Your membership is currently inactive. Please contact The FuelBox team.';
  end if;

  if v_client.portal_password_hash is null or v_client.portal_password_hash = '' then
    raise exception 'Portal password not configured yet. Please ask The FuelBox Admin to set your password.';
  end if;

  if crypt(trim(p_password), v_client.portal_password_hash) <> v_client.portal_password_hash then
    raise exception 'Invalid Client ID or password';
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');

  insert into public.client_portal_sessions (token, client_id, expires_at)
  values (v_token, v_client.id, now() + interval '30 days');

  return jsonb_build_object(
    'token', v_token,
    'clientId', v_client.id,
    'code', v_client.code,
    'name', v_client.name
  );
end;
$$;

create or replace function public.client_portal_get_dashboard(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess record;
  v_client record;
  v_sub record;
  v_logs jsonb;
  v_skips jsonb;
begin
  select s.* into v_sess
  from public.client_portal_sessions s
  where s.token = trim(coalesce(p_token, ''))
    and s.expires_at > now()
  limit 1;

  if not found then
    raise exception 'SESSION_EXPIRED';
  end if;

  select id, code, name, address, height_cm, weight_kg, goal, diet_preference, status
  into v_client
  from public.clients
  where id = v_sess.client_id
  limit 1;

  if not found or v_client.status <> 'active' then
    delete from public.client_portal_sessions where token = v_sess.token;
    raise exception 'INACTIVE_CLIENT';
  end if;

  select id, type, goal, meals, schedule, start_date, duration_days, base_end_date, end_date, status, scaled_menu
  into v_sub
  from public.subscriptions
  where client_id = v_client.id
    and status = 'active'
  order by created_at desc
  limit 1;

  if v_sub.id is not null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', ml.id,
          'log_date', ml.log_date,
          'meal_type', ml.meal_type,
          'status', ml.status,
          'action_type', ml.action_type,
          'is_carry_forward', ml.is_carry_forward
        )
        order by ml.log_date asc
      ),
      '[]'::jsonb
    )
    into v_logs
    from public.meal_logs ml
    where ml.subscription_id = v_sub.id;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', sr.id,
          'subscription_id', sr.subscription_id,
          'skip_date', sr.skip_date,
          'meals', sr.meals,
          'initiated_by', sr.initiated_by,
          'status', sr.status,
          'reason', sr.reason,
          'admin_note', sr.admin_note,
          'created_at', sr.created_at,
          'resolved_at', sr.resolved_at
        )
        order by sr.skip_date asc, sr.created_at desc
      ),
      '[]'::jsonb
    )
    into v_skips
    from public.skip_requests sr
    where sr.client_id = v_client.id
      and sr.subscription_id = v_sub.id;
  else
    v_logs := '[]'::jsonb;
    v_skips := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'client', jsonb_build_object(
      'id', v_client.id,
      'code', v_client.code,
      'name', v_client.name,
      'address', coalesce(v_client.address, ''),
      'height_cm', v_client.height_cm,
      'weight_kg', v_client.weight_kg,
      'goal', v_client.goal,
      'diet_preference', coalesce(v_client.diet_preference, 'Non-Veg')
    ),
    'subscription', case when v_sub.id is null then null else jsonb_build_object(
      'id', v_sub.id,
      'type', v_sub.type,
      'goal', v_sub.goal,
      'meals', coalesce(v_sub.meals, '[]'::jsonb),
      'schedule', v_sub.schedule,
      'start_date', v_sub.start_date,
      'duration_days', v_sub.duration_days,
      'base_end_date', v_sub.base_end_date,
      'end_date', v_sub.end_date,
      'status', v_sub.status,
      'scaled_menu', public.tfb_sanitize_scaled_menu(v_sub.scaled_menu)
    ) end,
    'mealLogs', v_logs,
    'skipRequests', v_skips
  );
end;
$$;

create or replace function public.client_portal_request_skip(
  p_token text,
  p_subscription_id uuid,
  p_skip_date date,
  p_meals text[],
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess record;
  v_client record;
  v_sub record;
  v_norm_meals text[];
  v_existing public.skip_requests;
  v_row public.skip_requests;
  v_now_ist timestamp := timezone('Asia/Kolkata', now());
  v_today_ist date := (timezone('Asia/Kolkata', now()))::date;
  v_time_ist time := (timezone('Asia/Kolkata', now()))::time;
  v_meal_check text;
  v_used_skip_days int := 0;
  v_date_already_counted boolean := false;
begin
  select s.* into v_sess
  from public.client_portal_sessions s
  where s.token = trim(coalesce(p_token, ''))
    and s.expires_at > now()
  limit 1;

  if not found then
    raise exception 'SESSION_EXPIRED';
  end if;

  select id, code, status into v_client
  from public.clients
  where id = v_sess.client_id;

  if not found or v_client.status <> 'active' then
    raise exception 'INACTIVE_CLIENT';
  end if;

  select * into v_sub
  from public.subscriptions
  where id = p_subscription_id and client_id = v_client.id and status = 'active';

  if not found then
    raise exception 'Active subscription not found';
  end if;

  select array_agg(distinct lower(trim(m)))
  into v_norm_meals
  from unnest(coalesce(p_meals, array[]::text[])) as m
  where lower(trim(m)) in ('breakfast', 'lunch', 'dinner');

  if coalesce(array_length(v_norm_meals, 1), 0) = 0 then
    raise exception 'Select at least one meal to skip';
  end if;

  -- Enforce strict cutoff times per meal in IST (Asia/Kolkata)
  foreach v_meal_check in array v_norm_meals loop
    if p_skip_date < v_today_ist then
      raise exception 'Time limit exceeded. Please inform earlier to skip this meal.';
    elsif v_meal_check = 'breakfast' then
      -- Breakfast must be skipped before 9:00 PM on the previous night
      if not (p_skip_date > v_today_ist + 1 or (p_skip_date = v_today_ist + 1 and v_time_ist < time '21:00:00')) then
        raise exception 'Time limit exceeded. Please inform earlier to skip this meal.';
      end if;
    elsif v_meal_check = 'lunch' then
      -- Lunch must be skipped before 9:00 AM on the same day
      if not (p_skip_date > v_today_ist or (p_skip_date = v_today_ist and v_time_ist < time '09:00:00')) then
        raise exception 'Time limit exceeded. Please inform earlier to skip this meal.';
      end if;
    elsif v_meal_check = 'dinner' then
      -- Dinner must be skipped before 4:00 PM on the same day
      if not (p_skip_date > v_today_ist or (p_skip_date = v_today_ist and v_time_ist < time '16:00:00')) then
        raise exception 'Time limit exceeded. Please inform earlier to skip this meal.';
      end if;
    end if;
  end loop;

  -- Enforce maximum 5 skip days per package (distinct dates across active skip requests & skipped meal_logs)
  select count(distinct d)::int into v_used_skip_days
  from (
    select skip_date as d
    from public.skip_requests
    where subscription_id = p_subscription_id
      and status in ('pending_admin', 'pending_client', 'confirmed')
    union
    select log_date as d
    from public.meal_logs
    where subscription_id = p_subscription_id
      and status = 'skipped'
  ) t;

  select exists(
    select 1 from public.skip_requests
    where subscription_id = p_subscription_id
      and skip_date = p_skip_date
      and status in ('pending_admin', 'pending_client', 'confirmed')
    union all
    select 1 from public.meal_logs
    where subscription_id = p_subscription_id
      and log_date = p_skip_date
      and status = 'skipped'
  ) into v_date_already_counted;

  if not v_date_already_counted and v_used_skip_days >= 5 then
    raise exception 'Maximum 5 skip days allowed per package.';
  end if;

  select * into v_existing
  from public.skip_requests
  where subscription_id = p_subscription_id
    and skip_date = p_skip_date
    and status in ('pending_admin', 'pending_client')
  order by created_at desc
  limit 1;

  if found and v_existing.initiated_by = 'admin' and v_existing.status = 'pending_client' then
    -- Mutual match: Admin initiated -> Client confirms right away!
    update public.skip_requests
    set status = 'confirmed',
        meals = v_norm_meals,
        updated_at = now(),
        resolved_at = now()
    where id = v_existing.id
    returning * into v_row;

    perform public.tfb_apply_skip_for_meals(p_subscription_id, p_skip_date, v_norm_meals);
  elsif found and v_existing.initiated_by = 'client' and v_existing.status = 'pending_admin' then
    update public.skip_requests
    set meals = v_norm_meals,
        reason = coalesce(p_reason, ''),
        updated_at = now()
    where id = v_existing.id
    returning * into v_row;
  else
    insert into public.skip_requests (
      client_id, subscription_id, skip_date, meals, initiated_by, status, reason
    )
    values (
      v_client.id, p_subscription_id, p_skip_date, v_norm_meals, 'client', 'pending_admin', coalesce(p_reason, '')
    )
    returning * into v_row;

    insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
    values (v_client.id, v_client.code, 'Client Portal', 'Requested Skip', 'skip_request', v_row.id::text, p_skip_date::text || ' · ' || array_to_string(v_norm_meals, ', '));
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'skip_date', v_row.skip_date,
    'meals', v_row.meals,
    'initiated_by', v_row.initiated_by,
    'status', v_row.status
  );
end;
$$;

create or replace function public.client_portal_confirm_skip(
  p_token text,
  p_request_id uuid,
  p_confirm boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess record;
  v_client record;
  v_req public.skip_requests;
  v_row public.skip_requests;
begin
  select s.* into v_sess
  from public.client_portal_sessions s
  where s.token = trim(coalesce(p_token, ''))
    and s.expires_at > now()
  limit 1;

  if not found then
    raise exception 'SESSION_EXPIRED';
  end if;

  select id, code, status into v_client
  from public.clients
  where id = v_sess.client_id;

  if not found or v_client.status <> 'active' then
    raise exception 'INACTIVE_CLIENT';
  end if;

  select * into v_req
  from public.skip_requests
  where id = p_request_id and client_id = v_client.id;

  if not found then
    raise exception 'Skip request not found';
  end if;

  if v_req.status <> 'pending_client' then
    raise exception 'Skip request is not waiting for your confirmation';
  end if;

  if p_confirm then
    update public.skip_requests
    set status = 'confirmed',
        updated_at = now(),
        resolved_at = now()
    where id = p_request_id
    returning * into v_row;

    perform public.tfb_apply_skip_for_meals(v_req.subscription_id, v_req.skip_date, v_req.meals);

    insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
    values (v_client.id, v_client.code, 'Client Portal', 'Confirmed Admin Skip', 'skip_request', v_row.id::text, v_req.skip_date::text || ' · ' || array_to_string(v_req.meals, ', '));
  else
    update public.skip_requests
    set status = 'rejected',
        updated_at = now(),
        resolved_at = now()
    where id = p_request_id
    returning * into v_row;

    insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
    values (v_client.id, v_client.code, 'Client Portal', 'Declined Admin Skip', 'skip_request', v_row.id::text, v_req.skip_date::text);
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'skip_date', v_row.skip_date,
    'status', v_row.status
  );
end;
$$;

create or replace function public.client_portal_logout(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.client_portal_sessions where token = trim(coalesce(p_token, ''));
$$;

-- 8. Explicit Execute Grants
grant execute on function public.admin_set_client_portal_password(uuid, text) to authenticated;
grant execute on function public.admin_initiate_skip_request(uuid, uuid, date, text[], text) to authenticated;
grant execute on function public.admin_resolve_skip_request(uuid, boolean, text) to authenticated;

grant execute on function public.client_portal_login(text, text) to anon, authenticated;
grant execute on function public.client_portal_get_dashboard(text) to anon, authenticated;
grant execute on function public.client_portal_request_skip(text, uuid, date, text[], text) to anon, authenticated;
grant execute on function public.client_portal_confirm_skip(text, uuid, boolean) to anon, authenticated;
grant execute on function public.client_portal_logout(text) to anon, authenticated;
