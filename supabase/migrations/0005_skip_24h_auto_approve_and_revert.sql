-- Migration 0005: Skip 24-Hour Auto-Approve & Admin Revert / Cancel Workflow
-- Safe, idempotent migration expanding skip_requests statuses and adding auto-approve + revert RPCs.

-- 1. Expand allowed statuses on skip_requests to include auto_approved and reverted
do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'skip_requests'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%status%'
  loop
    execute format('alter table public.skip_requests drop constraint if exists %I', v_con);
  end loop;
end $$;

alter table public.skip_requests
  add constraint skip_requests_status_check
  check (status in ('pending_admin', 'pending_client', 'confirmed', 'auto_approved', 'rejected', 'reverted'));

-- 2. Helper to revert a skip's meal_logs & carry-forward extension cleanly
create or replace function public.tfb_revert_skip_for_meals(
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
  v_skip_log record;
  v_latest_cf_id uuid;
  v_new_end date;
begin
  select * into v_sub from public.subscriptions where id = p_subscription_id;
  if not found then
    return;
  end if;

  foreach v_meal in array coalesce(p_meals, array[]::text[]) loop
    v_meal := lower(trim(v_meal));
    if v_meal not in ('breakfast', 'lunch', 'dinner') then
      continue;
    end if;

    select id, is_carry_forward
    into v_skip_log
    from public.meal_logs
    where subscription_id = v_sub.id
      and log_date = p_skip_date
      and meal_type = v_meal
      and status = 'skipped'
    limit 1;

    if found then
      if v_skip_log.is_carry_forward then
        update public.meal_logs
        set status = 'scheduled'
        where id = v_skip_log.id;
      else
        delete from public.meal_logs where id = v_skip_log.id;
      end if;

      -- Remove one trailing scheduled carry-forward placeholder for this meal
      select id into v_latest_cf_id
      from public.meal_logs
      where subscription_id = v_sub.id
        and meal_type = v_meal
        and is_carry_forward = true
        and status = 'scheduled'
      order by log_date desc
      limit 1;

      if v_latest_cf_id is not null then
        delete from public.meal_logs where id = v_latest_cf_id;
      end if;
    end if;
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

-- 3. Auto-approve any admin-initiated skip pending client confirmation for >= 24 hours
create or replace function public.tfb_auto_approve_expired_admin_skips()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req record;
  v_client record;
  v_count int := 0;
begin
  for v_req in
    select *
    from public.skip_requests
    where initiated_by = 'admin'
      and status = 'pending_client'
      and created_at <= now() - interval '24 hours'
  loop
    update public.skip_requests
    set status = 'auto_approved',
        admin_note = case
          when coalesce(trim(admin_note), '') = '' then 'Auto-Approved after 24h'
          else admin_note || ' · Auto-Approved after 24h'
        end,
        updated_at = now(),
        resolved_at = now()
    where id = v_req.id;

    perform public.tfb_apply_skip_for_meals(v_req.subscription_id, v_req.skip_date, v_req.meals);

    select id, code into v_client from public.clients where id = v_req.client_id;
    insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
    values (
      v_req.client_id,
      v_client.code,
      'System (24h Timer)',
      'Auto-Approved Skip after 24h',
      'skip_request',
      v_req.id::text,
      v_req.skip_date::text || ' · ' || array_to_string(v_req.meals, ', ')
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 4. Admin RPC: trigger auto-approve sweep
create or replace function public.admin_auto_approve_expired_skips()
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Unauthorized';
  end if;
  return public.tfb_auto_approve_expired_admin_skips();
end;
$$;

-- 5. Admin RPC: Revert / Cancel any pending, confirmed, or auto-approved skip
create or replace function public.admin_revert_skip_request(
  p_request_id uuid,
  p_note text default ''
)
returns public.skip_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.skip_requests;
  v_row public.skip_requests;
  v_client record;
  v_was_applied boolean;
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Unauthorized';
  end if;

  select * into v_req from public.skip_requests where id = p_request_id;
  if not found then
    raise exception 'Skip request not found';
  end if;

  if v_req.status in ('reverted', 'rejected') then
    return v_req;
  end if;

  v_was_applied := v_req.status in ('confirmed', 'auto_approved');

  update public.skip_requests
  set status = 'reverted',
      admin_note = coalesce(nullif(trim(p_note), ''), 'Reverted / Cancelled by Admin'),
      updated_at = now(),
      resolved_at = now()
  where id = p_request_id
  returning * into v_row;

  if v_was_applied then
    perform public.tfb_revert_skip_for_meals(v_req.subscription_id, v_req.skip_date, v_req.meals);
  end if;

  select id, code into v_client from public.clients where id = v_req.client_id;
  insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
  values (
    v_req.client_id,
    v_client.code,
    'Admin',
    'Reverted / Cancelled Skip',
    'skip_request',
    v_row.id::text,
    v_req.skip_date::text || ' · ' || array_to_string(v_req.meals, ', ')
  );

  return v_row;
end;
$$;

-- 6. Refresh client_portal_get_dashboard so expired admin skips auto-approve cleanly before reading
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
  v_today_ist date := (timezone('Asia/Kolkata', now()))::date;
  v_pub public.daily_sticker_publishes;
  v_chk_snapshot jsonb;
  v_today_publish jsonb;
begin
  perform public.tfb_auto_approve_expired_admin_skips();

  select s.*
  into v_sess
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

  select *
  into v_pub
  from public.daily_sticker_publishes
  where publish_date = v_today_ist
  limit 1;

  if found then
    v_today_publish := jsonb_build_object(
      'date', v_today_ist,
      'breakfast', jsonb_build_object('status', v_pub.breakfast_status, 'published', v_pub.breakfast_published),
      'lunch', jsonb_build_object('status', v_pub.lunch_status, 'published', v_pub.lunch_published),
      'dinner', jsonb_build_object('status', v_pub.dinner_status, 'published', v_pub.dinner_published)
    );
  else
    select report_snapshot->'stickerPublishes'
    into v_chk_snapshot
    from public.daily_checklists
    where date = v_today_ist
    limit 1;

    v_today_publish := jsonb_build_object(
      'date', v_today_ist,
      'breakfast', coalesce(v_chk_snapshot->'breakfast', jsonb_build_object('status', 'hidden', 'published', false)),
      'lunch', coalesce(v_chk_snapshot->'lunch', jsonb_build_object('status', 'hidden', 'published', false)),
      'dinner', coalesce(v_chk_snapshot->'dinner', jsonb_build_object('status', 'hidden', 'published', false))
    );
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
    'skipRequests', v_skips,
    'todayPublish', v_today_publish
  );
end;
$$;

grant execute on function public.admin_auto_approve_expired_skips() to authenticated;
grant execute on function public.admin_revert_skip_request(uuid, text) to authenticated;
grant execute on function public.client_portal_get_dashboard(text) to anon, authenticated;
