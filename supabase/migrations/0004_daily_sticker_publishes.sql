-- =============================================================================
-- THE FUEL BOX (TFB) — Today's Stickers Update Publish Gate & Sticker Sync
-- Run this migration in your Supabase SQL Editor.
-- Safe & idempotent: does NOT alter or delete any existing records.
-- =============================================================================

-- 1. Daily Per-Meal Sticker Publish State Table (Breakfast / Lunch / Dinner)
create table if not exists public.daily_sticker_publishes (
  publish_date date primary key,
  breakfast_status text not null default 'hidden' check (breakfast_status in ('hidden', 'saved', 'no_update')),
  lunch_status text not null default 'hidden' check (lunch_status in ('hidden', 'saved', 'no_update')),
  dinner_status text not null default 'hidden' check (dinner_status in ('hidden', 'saved', 'no_update')),
  breakfast_published boolean not null default false,
  lunch_published boolean not null default false,
  dinner_published boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.daily_sticker_publishes enable row level security;
drop policy if exists "staff_all" on public.daily_sticker_publishes;
create policy "staff_all" on public.daily_sticker_publishes
  for all to authenticated using (true) with check (true);

-- 2. Keep stickerName & hideWeightOnSticker while stripping all internal financial/cost fields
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
                  'stickerName', ing->>'stickerName',
                  'hideWeightOnSticker', coalesce((ing->>'hideWeightOnSticker')::boolean, false),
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

-- 3. Update client_portal_get_dashboard to include todayPublish status (IST date)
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

grant execute on function public.client_portal_get_dashboard(text) to anon, authenticated;
