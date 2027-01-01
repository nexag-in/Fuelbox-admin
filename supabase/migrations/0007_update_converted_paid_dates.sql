-- =============================================================================
-- THE FUEL BOX (TFB) — Sync Converted Payment Paid Dates to Plan Start Dates
-- Updates already-entered Convert / Initial paid dates across ALL tables:
--   1. public.payment_entries.paid_on
--   2. public.payments.payment_date
--   3. public.payment_allocations.allocation_date
-- Targets:
--   - Vivi     -> 2026-12-14 (14/12/2026)
--   - Adithyan -> 2026-12-21 (21/12/2026)
--   - Ganesh   -> 2026-12-09 (09/12/2026)
-- Run this script once in the Supabase SQL Editor (Project: xzwlvytenvpzhpmiavuz).
-- =============================================================================

with target_clients as (
  select
    c.id as client_id,
    c.code,
    c.name,
    case
      when lower(c.name) like '%vivi%' then date '2026-12-14'
      when lower(c.name) like '%adith%' or lower(c.name) like '%addith%' then date '2026-12-21'
      when lower(c.name) like '%ganesh%' then date '2026-12-09'
    end as target_paid_date
  from public.clients c
  where lower(c.name) like '%vivi%'
     or lower(c.name) like '%adith%'
     or lower(c.name) like '%addith%'
     or lower(c.name) like '%ganesh%'
),
target_payments as (
  select
    p.id as payment_id,
    p.payment_date as old_payment_date,
    tc.client_id,
    tc.code,
    tc.name,
    tc.target_paid_date
  from public.payments p
  join target_clients tc on tc.client_id = p.client_id
  where p.status = 'active'
    and p.kind in ('trial', 'package')
),
convert_entries as (
  select
    pe.id as entry_id,
    pe.payment_id,
    pe.paid_on as old_paid_on,
    tp.old_payment_date,
    tp.target_paid_date,
    row_number() over (partition by pe.payment_id order by pe.created_at asc, pe.id asc) as rn
  from public.payment_entries pe
  join target_payments tp on tp.payment_id = pe.payment_id
  where pe.notes ilike '%conversion%'
     or pe.notes ilike '%direct client%'
     or pe.notes ilike '%upgrade%'
     or pe.notes ilike '%convert%'
     or pe.notes ilike '%plan payment%'
     or pe.paid_on = tp.old_payment_date
),
chosen_entries as (
  select entry_id, payment_id, old_paid_on, target_paid_date
  from convert_entries
  where rn = 1 or old_paid_on = old_payment_date
),
upd_entries as (
  update public.payment_entries pe
  set paid_on = ce.target_paid_date
  from chosen_entries ce
  where pe.id = ce.entry_id
  returning pe.id, pe.payment_id, pe.paid_on
),
upd_payments as (
  update public.payments p
  set payment_date = tp.target_paid_date
  from target_payments tp
  where p.id = tp.payment_id
  returning p.id, p.payment_date
),
upd_allocations as (
  update public.payment_allocations pa
  set allocation_date = coalesce(ue.paid_on, up.payment_date)
  from target_payments tp
  left join upd_payments up on up.id = tp.payment_id
  left join upd_entries ue on ue.payment_id = tp.payment_id
  where pa.payment_id = tp.payment_id
    and (pa.payment_entry_id = ue.id or pa.payment_entry_id is null)
  returning pa.id
)
insert into public.audit_logs (client_id, client_code, actor, action, entity, entity_id, details)
select
  tc.client_id,
  tc.code,
  'Admin',
  'Updated Convert Paid Date',
  'payment',
  tc.client_id::text,
  'Synced convert payment_date, paid_on & allocation_date to ' || to_char(tc.target_paid_date, 'DD-MM-YYYY')
from target_clients tc;

-- Verification output
select
  c.code,
  c.name,
  s.start_date as meal_plan_start_date,
  p.txn_id,
  p.payment_date as payments_payment_date,
  pe.paid_on as payment_entries_paid_on,
  pa.allocation_date as payment_allocations_date
from public.clients c
join public.payments p on p.client_id = c.id and p.status = 'active'
left join public.subscriptions s on s.id = p.subscription_id
left join public.payment_entries pe on pe.payment_id = p.id
left join public.payment_allocations pa on pa.payment_id = p.id and pa.active = true
where lower(c.name) like '%vivi%'
   or lower(c.name) like '%adith%'
   or lower(c.name) like '%addith%'
   or lower(c.name) like '%ganesh%'
order by c.name, pe.created_at;
