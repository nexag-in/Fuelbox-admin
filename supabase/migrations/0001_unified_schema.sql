-- =============================================================================
-- THE FUEL BOX (TFB) — Unified Supabase Schema (ZERO Demo Data)
-- Run this migration in your Supabase SQL Editor.
-- Seeds ONLY:
--   - Allocation settings defaults (Product ₹20, Delivery ₹8, Profit ₹100/80/70, Food 70/30)
--   - Zeroed opening balances
--   - Real 6-Day Master Menu & Food Items baseline
--   - Automatic role mapping trigger for the 6 staff emails
-- =============================================================================

create extension if not exists "pgcrypto";

create sequence if not exists public.client_code_seq start 1;
create sequence if not exists public.txn_seq start 1001;

-- 1. Role Access Table & Auto-Role Trigger
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null unique,
  email text not null,
  display_name text not null default '',
  role text not null check (role in ('admin', 'sales', 'kitchen', 'product', 'delivery', 'finance')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_staff_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
  assigned_name text;
begin
  case lower(new.email)
    when 'admin@tfb.in' then assigned_role := 'admin'; assigned_name := 'Admin';
    when 'sales@tfb.in' then assigned_role := 'sales'; assigned_name := 'Sales Team';
    when 'kitchen@tfb.in' then assigned_role := 'kitchen'; assigned_name := 'Chef / Kitchen';
    when 'product@tfb.in' then assigned_role := 'product'; assigned_name := 'Jinto · Product';
    when 'delivery@tfb.in' then assigned_role := 'delivery'; assigned_name := 'Delivery Lead';
    when 'finance@tfb.in' then assigned_role := 'finance'; assigned_name := 'Ajith · Finance';
    else assigned_role := null;
  end case;

  if assigned_role is not null then
    insert into public.user_roles (user_id, email, display_name, role)
    values (new.id, lower(new.email), assigned_name, assigned_role)
    on conflict (user_id) do update
      set email = excluded.email,
          display_name = excluded.display_name,
          role = excluded.role;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_tfb on auth.users;
create trigger on_auth_user_created_tfb
  after insert on auth.users
  for each row execute function public.handle_new_staff_user();

-- 2. Allocation Settings & Opening Balances
create table if not exists public.allocation_settings (
  id int primary key default 1 check (id = 1),
  product_per_box numeric(12,2) not null default 20,
  delivery_per_box numeric(12,2) not null default 8,
  profit_per_box_1_meal numeric(12,2) not null default 100,
  profit_per_box_2_meals numeric(12,2) not null default 80,
  profit_per_box_3_meals numeric(12,2) not null default 70,
  food_open_pct numeric(5,2) not null default 70,
  food_reserve_pct numeric(5,2) not null default 30,
  auto_expire_hours int not null default 24 check (auto_expire_hours between 1 and 72),
  updated_at timestamptz not null default now()
);

insert into public.allocation_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.opening_balances (
  account text primary key check (account in ('food_open', 'food_reserve', 'product', 'delivery', 'profit')),
  amount numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.opening_balances (account, amount) values
  ('food_open', 0),
  ('food_reserve', 0),
  ('product', 0),
  ('delivery', 0),
  ('profit', 0)
on conflict (account) do nothing;

-- 3. Food Items Catalog & Master Menu Overrides
create table if not exists public.food_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null check (unit in ('g', 'pcs', 'included')),
  cost_per_unit numeric(12,4) not null default 0,
  cost_label text not null default '',
  macro_role text not null default 'fixed' check (macro_role in ('protein', 'carb', 'fixed')),
  created_at timestamptz not null default now()
);

create table if not exists public.master_menu_custom (
  id uuid primary key default gen_random_uuid(),
  day text not null,
  meal text not null,
  title text not null,
  ingredients_json jsonb not null default '[]'::jsonb,
  base_cost numeric(12,2) not null default 0,
  macros_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique(day, meal)
);

-- 4. Enquiries (Sales Lead + Quotation)
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone varchar(20) not null,
  address text not null default '',
  height_cm numeric(6,2),
  weight_kg numeric(6,2),
  goal text not null,
  activity text not null,
  lead_source text not null,
  lead_source_detail text not null default '',
  target_protein numeric(8,2) not null,
  target_carbs numeric(8,2) not null,
  target_fat numeric(8,2) not null,
  target_fiber numeric(8,2) not null,
  target_calories numeric(8,2) not null,
  split_mode text not null default 'equal_33',
  custom_meal_targets jsonb not null default '{}'::jsonb,
  plan_type text not null check (plan_type in ('trial', 'package')),
  duration_days int not null,
  schedule text not null check (schedule in ('mon_to_fri', 'mon_to_sat')),
  meals jsonb not null default '[]'::jsonb,
  scaled_menu jsonb not null default '[]'::jsonb,
  avg_food_per_box numeric(12,2) not null default 0,
  product_cost_per_box numeric(12,2) not null default 20,
  profit_per_box numeric(12,2) not null default 100,
  delivery_cost_per_box numeric(12,2) not null default 8,
  discount_type text not null default 'none',
  discount_value numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  final_total_price numeric(14,2) not null default 0,
  status text not null default 'quoted' check (status in ('new', 'quoted', 'converted')),
  converted_client_id uuid,
  created_at timestamptz not null default now()
);

-- 5. Clients, Subscriptions, Meal Logs
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default ('TFBC' || lpad(nextval('public.client_code_seq')::text, 3, '0')),
  name text not null,
  phone varchar(20) not null,
  address text not null default '',
  height_cm numeric(6,2),
  weight_kg numeric(6,2),
  goal text not null default 'Healthy Meal',
  activity text not null default 'Gym / Active',
  lead_source text not null default 'Direct TFB Website',
  lead_source_detail text not null default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  enquiry_id uuid references public.enquiries(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.peek_next_client_code()
returns text
language sql
security invoker
set search_path = public
as $$
  select 'TFBC' || lpad((case when is_called then last_value + 1 else last_value end)::text, 3, '0')
  from public.client_code_seq;
$$;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  type text not null check (type in ('trial', 'package')),
  goal text not null,
  meals jsonb not null default '[]'::jsonb,
  schedule text not null check (schedule in ('mon_to_fri', 'mon_to_sat')),
  start_date date not null,
  duration_days int not null,
  base_end_date date not null,
  end_date date not null,
  status text not null default 'active' check (status in ('active', 'converted', 'expired')),
  converted_from uuid references public.subscriptions(id),
  target_macros jsonb not null default '{}'::jsonb,
  scaled_menu jsonb not null default '[]'::jsonb,
  package_amount numeric(14,2) not null default 0,
  product_rate numeric(12,2) not null default 20,
  delivery_rate numeric(12,2) not null default 8,
  profit_rate numeric(12,2) not null default 100,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  log_date date not null,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner')),
  status text not null default 'scheduled' check (status in ('delivered', 'skipped', 'rejected', 'scheduled')),
  action_type text check (action_type in ('skip', 'reject')),
  is_carry_forward boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists meal_logs_sub_idx on public.meal_logs(subscription_id, log_date);

-- 6. Payments, Payment Entries, Waterfall + 70/30 Allocations
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  txn_id text not null unique default ('TFB-' || lpad(nextval('public.txn_seq')::text, 6, '0')),
  client_id uuid not null references public.clients(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  kind text not null check (kind in ('trial', 'package', 'balance')),
  total_amount numeric(14,2) not null default 0,
  paid_amount numeric(14,2) not null default 0,
  balance_amount numeric(14,2) not null default 0,
  balance_due_date date,
  method text not null default 'UPI',
  payment_date date not null default current_date,
  status text not null default 'active' check (status in ('active', 'removed')),
  removed_reason text,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.payment_entries (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  txn_id text not null default ('TFB-' || lpad(nextval('public.txn_seq')::text, 6, '0')),
  amount numeric(14,2) not null,
  paid_on date not null default current_date,
  method text not null default 'UPI',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  payment_entry_id uuid references public.payment_entries(id) on delete cascade,
  txn_id text not null,
  boxes int not null,
  product_amount numeric(14,2) not null default 0,
  delivery_amount numeric(14,2) not null default 0,
  profit_amount numeric(14,2) not null default 0,
  food_total_amount numeric(14,2) not null default 0,
  food_open_amount numeric(14,2) not null default 0,
  food_reserve_amount numeric(14,2) not null default 0,
  allocation_date date not null default current_date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. 30% Locked Reserve Unlock Requests, Account Expenses, Manual Income
create table if not exists public.reserve_unlock_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by text not null,
  amount numeric(14,2) not null check (amount > 0),
  category text not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by text,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.account_expenses (
  id uuid primary key default gen_random_uuid(),
  txn_id text not null unique default ('EXP-' || lpad(nextval('public.txn_seq')::text, 6, '0')),
  account text not null check (account in ('food', 'product', 'delivery', 'profit')),
  category text not null,
  party text not null default '',
  item_name text not null default '',
  description text not null default '',
  quantity numeric(14,3),
  unit text not null default '',
  amount numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  notes text not null default '',
  uses_reserve boolean not null default false,
  status text not null default 'active' check (status in ('active', 'removed')),
  removed_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.manual_income (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('receivable', 'received')),
  party text not null,
  description text not null default '',
  expected_amount numeric(14,2) not null default 0,
  received_amount numeric(14,2) not null default 0,
  entry_date date not null default current_date,
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'removed')),
  removed_reason text,
  created_at timestamptz not null default now()
);

-- 8. Daily Checklists, Inventory & Audit Logs
create table if not exists public.daily_checklists (
  date date primary key,
  meals_updated boolean not null default false,
  food_expense_checked boolean not null default false,
  food_no_expense boolean not null default false,
  product_expense_checked boolean not null default false,
  product_no_expense boolean not null default false,
  closed_at timestamptz,
  report_snapshot jsonb not null default '{}'::jsonb
);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null check (category in ('raw_material', 'packaging')),
  unit text not null,
  current_stock numeric(14,3) not null default 0,
  min_threshold numeric(14,3) not null default 0,
  unit_cost numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  type text not null check (type in ('restock', 'consume', 'adjust')),
  quantity numeric(14,3) not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id bigserial primary key,
  client_id uuid,
  client_code text,
  actor text not null default 'Staff',
  action text not null,
  entity text not null,
  entity_id text,
  details text not null default '',
  created_at timestamptz not null default now()
);

-- 9. Seed ONLY Master Food Items Catalog (Zero Demo Clients/Enquiries/Stock)
insert into public.food_items (name, unit, cost_per_unit, cost_label, macro_role) values
  ('Dry Channa', 'g', 0.40, '₹40/100g', 'protein'),
  ('Carrot/Cucumber/Onion & Dressing', 'included', 30, 'Included', 'fixed'),
  ('Fresh Fruits', 'g', 0.20, '₹20/100g', 'fixed'),
  ('Egg', 'pcs', 9, '₹9/pc', 'protein'),
  ('Rice', 'g', 0.10, '₹10/100g', 'carb'),
  ('Oil/Onion & Masala', 'included', 20, 'Included', 'fixed'),
  ('Chicken', 'g', 0.60, '₹60/100g', 'protein'),
  ('Chicken Masala', 'included', 10, 'Included', 'fixed'),
  ('Carrot & Peas', 'g', 0.25, '₹25/100g', 'fixed'),
  ('Soya', 'g', 0.40, '₹40/100g', 'protein'),
  ('Oil & Others', 'included', 10, 'Included', 'fixed'),
  ('Sweet Potato', 'g', 0.15, '₹15/100g', 'carb'),
  ('Oats', 'g', 0.40, '₹40/100g', 'protein'),
  ('Banana', 'pcs', 15, '₹15/pc', 'carb'),
  ('Nuts & Others', 'included', 20, 'Included', 'fixed'),
  ('Honey', 'included', 10, 'Included', 'fixed'),
  ('Bread', 'pcs', 8, '₹8/pc', 'carb'),
  ('Paneer', 'g', 0.60, '₹60/100g', 'protein'),
  ('Vegetables', 'g', 0.25, '₹25/100g', 'fixed'),
  ('Ragi Dosa', 'pcs', 10, '₹10/pc', 'carb'),
  ('Green Gram', 'g', 0.40, '₹40/100g', 'protein'),
  ('Aval', 'g', 0.40, '₹40/100g', 'carb'),
  ('Dates', 'pcs', 5, '₹5/pc', 'carb'),
  ('Chapati', 'pcs', 10, '₹10/pc', 'carb'),
  ('Keerai', 'g', 0.25, '₹25/100g', 'fixed'),
  ('Kambu Dosa', 'pcs', 10, '₹10/pc', 'carb'),
  ('Vegetables & Others', 'included', 30, 'Included', 'fixed'),
  ('Green Chicken Masala', 'included', 10, 'Included', 'fixed'),
  ('Pancake', 'pcs', 10, '₹10/pc', 'carb'),
  ('Kidney Beans/Rajma', 'g', 0.40, '₹40/100g', 'protein'),
  ('Vegetables & Dressing', 'included', 30, 'Included', 'fixed'),
  ('Green Gram Dosa', 'pcs', 10, '₹10/pc', 'carb')
on conflict (name) do nothing;

-- 10. Row-Level Security (Authenticated staff access across unified DB)
alter table public.user_roles enable row level security;
alter table public.allocation_settings enable row level security;
alter table public.opening_balances enable row level security;
alter table public.food_items enable row level security;
alter table public.master_menu_custom enable row level security;
alter table public.enquiries enable row level security;
alter table public.clients enable row level security;
alter table public.subscriptions enable row level security;
alter table public.meal_logs enable row level security;
alter table public.payments enable row level security;
alter table public.payment_entries enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.reserve_unlock_requests enable row level security;
alter table public.account_expenses enable row level security;
alter table public.manual_income enable row level security;
alter table public.daily_checklists enable row level security;
alter table public.inventory_items enable row level security;
alter table public.inventory_transactions enable row level security;
alter table public.audit_logs enable row level security;

create policy "own_role_read" on public.user_roles for select to authenticated using (auth.uid() = user_id);
create policy "own_role_upsert" on public.user_roles for insert to authenticated with check (auth.uid() = user_id);

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'allocation_settings','opening_balances','food_items','master_menu_custom',
    'enquiries','clients','subscriptions','meal_logs','payments','payment_entries',
    'payment_allocations','reserve_unlock_requests','account_expenses','manual_income',
    'daily_checklists','inventory_items','inventory_transactions','audit_logs'
  ] loop
    execute format('drop policy if exists "staff_all" on public.%I', tbl);
    execute format('create policy "staff_all" on public.%I for all to authenticated using (true) with check (true)', tbl);
  end loop;
end $$;

grant usage, select on sequence public.client_code_seq, public.txn_seq to authenticated;
grant execute on function public.peek_next_client_code() to authenticated;
