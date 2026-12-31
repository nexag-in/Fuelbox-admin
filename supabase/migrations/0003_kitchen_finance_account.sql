-- =============================================================================
-- THE FUEL BOX (TFB) — Kitchen Cost & Finance Account Migration
-- Run cleanly in Supabase SQL Editor (safe & idempotent).
-- =============================================================================

alter table if exists public.allocation_settings
  add column if not exists kitchen_per_box numeric(12,2) not null default 5;

update public.allocation_settings
set kitchen_per_box = coalesce(kitchen_per_box, 5)
where id = 1;

alter table if exists public.opening_balances
  drop constraint if exists opening_balances_account_check;

alter table if exists public.opening_balances
  add constraint opening_balances_account_check
  check (account in ('food_open', 'food_reserve', 'kitchen', 'product', 'delivery', 'profit'));

insert into public.opening_balances (account, amount)
values ('kitchen', 0)
on conflict (account) do nothing;

alter table if exists public.payment_allocations
  add column if not exists kitchen_amount numeric(14,2) not null default 0;

alter table if exists public.enquiries
  add column if not exists kitchen_cost_per_box numeric(12,2) not null default 5;

alter table if exists public.subscriptions
  add column if not exists kitchen_rate numeric(12,2) not null default 5;

alter table if exists public.account_expenses
  drop constraint if exists account_expenses_account_check;

alter table if exists public.account_expenses
  add constraint account_expenses_account_check
  check (account in ('food', 'kitchen', 'product', 'delivery', 'profit'));
