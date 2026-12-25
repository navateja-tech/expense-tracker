-- Trackly Cloud Sync Schema (Supabase / PostgreSQL)
-- Run this entire script inside Supabase Dashboard -> SQL Editor -> New Query

create extension if not exists pgcrypto;

-- Auto-update updated_at trigger helper
create or replace function public.handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- 1. Products table (must precede expenses & product_events for FK references)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  price numeric(12, 2) not null,
  quantity numeric(12, 3),
  unit text,
  status text not null default 'unopened' check (status in ('unopened', 'active', 'paused', 'finished')),
  bought_date date not null,
  started_date date,
  finished_date date,
  paused_days integer not null default 0,
  last_paused_at date,
  total_days integer,
  cost_per_day numeric(12, 4),
  notes text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_user_updated on public.products (user_id, updated_at);
create index if not exists idx_products_user_status on public.products (user_id, status);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.handle_updated_at();

alter table public.products enable row level security;

drop policy if exists "Users manage own products" on public.products;
create policy "Users manage own products"
  on public.products
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Expenses table
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  amount numeric(12, 2) not null,
  category text not null,
  date date not null,
  track_lifespan boolean not null default false,
  product_id uuid references public.products(id) on delete set null,
  quantity numeric(12, 3),
  unit text,
  is_reimbursable boolean not null default false,
  reimbursed boolean not null default false,
  person_name text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_expenses_user_updated on public.expenses (user_id, updated_at);
create index if not exists idx_expenses_user_date on public.expenses (user_id, date desc);

drop trigger if exists trg_expenses_updated_at on public.expenses;
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.handle_updated_at();

alter table public.expenses enable row level security;

drop policy if exists "Users manage own expenses" on public.expenses;
create policy "Users manage own expenses"
  on public.expenses
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Product Events table
create table if not exists public.product_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  type text not null check (type in ('bought', 'started', 'paused', 'resumed', 'finished', 'note')),
  date date not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_events_user_updated on public.product_events (user_id, updated_at);
create index if not exists idx_product_events_product on public.product_events (product_id);

drop trigger if exists trg_product_events_updated_at on public.product_events;
create trigger trg_product_events_updated_at
  before update on public.product_events
  for each row execute function public.handle_updated_at();

alter table public.product_events enable row level security;

drop policy if exists "Users manage own product_events" on public.product_events;
create policy "Users manage own product_events"
  on public.product_events
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Settings table
create table if not exists public.settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create index if not exists idx_settings_user_updated on public.settings (user_id, updated_at);

drop trigger if exists trg_settings_updated_at on public.settings;
create trigger trg_settings_updated_at
  before update on public.settings
  for each row execute function public.handle_updated_at();

alter table public.settings enable row level security;

drop policy if exists "Users manage own settings" on public.settings;
create policy "Users manage own settings"
  on public.settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
