-- ============================================================================
-- Personal Finance Insight Tracker — Supabase / PostgreSQL schema
-- Safe to re-run: uses CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE,
-- DROP POLICY IF EXISTS, and never drops tables or deletes existing data.
-- Paste this whole file into Supabase SQL Editor > New query > Run.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  currency text not null default 'USD',
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('income', 'expense')),
  color text,
  is_default boolean not null default false,
  unique (user_id, name, type)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  type text not null check (type in ('income', 'expense')),
  amount_cents bigint not null check (amount_cents > 0),
  transaction_date date not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  limit_cents bigint not null check (limit_cents > 0),
  unique (user_id, category_id, month)
);

create table if not exists public.ai_insights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 500),
  answer text not null,
  period_start date,
  period_end date,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. INDEXES
-- ---------------------------------------------------------------------------

create index if not exists transactions_user_date_idx on public.transactions (user_id, transaction_date desc);
create index if not exists transactions_user_category_idx on public.transactions (user_id, category_id);
create index if not exists categories_user_type_idx on public.categories (user_id, type);
create index if not exists budgets_user_month_idx on public.budgets (user_id, month);
create index if not exists ai_insights_user_created_idx on public.ai_insights (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. VIEWS (security_invoker = true means the caller's RLS policies apply)
-- ---------------------------------------------------------------------------

create or replace view public.v_monthly_totals_by_category
with (security_invoker = true)
as
select
  t.user_id,
  to_char(t.transaction_date, 'YYYY-MM') as month,
  t.type,
  c.id as category_id,
  coalesce(c.name, 'Uncategorized') as category_name,
  coalesce(c.color, '#94a3b8') as color,
  sum(t.amount_cents)::bigint as total_cents,
  count(*)::bigint as transaction_count
from public.transactions t
left join public.categories c on c.id = t.category_id
group by t.user_id, to_char(t.transaction_date, 'YYYY-MM'), t.type, c.id, c.name, c.color;
alter view public.v_monthly_totals_by_category set (security_invoker = true);

create or replace view public.v_monthly_summary
with (security_invoker = true)
as
select
  t.user_id,
  to_char(t.transaction_date, 'YYYY-MM') as month,
  coalesce(sum(t.amount_cents) filter (where t.type = 'income'), 0)::bigint as income_cents,
  coalesce(sum(t.amount_cents) filter (where t.type = 'expense'), 0)::bigint as expense_cents,
  count(*)::bigint as transaction_count
from public.transactions t
group by t.user_id, to_char(t.transaction_date, 'YYYY-MM');
alter view public.v_monthly_summary set (security_invoker = true);

-- ---------------------------------------------------------------------------
-- 4. RPC FUNCTIONS (invoker rights by default, so RLS still applies)
-- ---------------------------------------------------------------------------

-- Totals by category for one month (pass p_month = null for all months).
create or replace function public.rpc_monthly_totals_by_category(p_month text default null)
returns table (
  month text,
  type text,
  category_id uuid,
  category_name text,
  color text,
  total_cents bigint,
  transaction_count bigint
)
language sql stable
set search_path = public
as $$
  select v.month, v.type, v.category_id, v.category_name, v.color,
         v.total_cents, v.transaction_count
  from public.v_monthly_totals_by_category v
  where v.user_id = auth.uid()
    and (p_month is null or v.month = p_month)
  order by v.month desc, v.total_cents desc;
$$;

-- Per-month income, expenses, net and savings rate for the last p_months months.
create or replace function public.rpc_monthly_summary(p_months integer default 6)
returns table (
  month text,
  income_cents bigint,
  expense_cents bigint,
  net_cents bigint,
  savings_rate numeric,
  transaction_count bigint
)
language sql stable
set search_path = public
as $$
  select v.month,
         v.income_cents,
         v.expense_cents,
         (v.income_cents - v.expense_cents)::bigint as net_cents,
         case when v.income_cents > 0
              then round(((v.income_cents - v.expense_cents)::numeric / v.income_cents) * 100, 1)
              else 0 end as savings_rate,
         v.transaction_count
  from public.v_monthly_summary v
  where v.user_id = auth.uid()
  order by v.month desc
  limit greatest(coalesce(p_months, 6), 1);
$$;

-- Budget usage for a month: spent comes only from that category's expenses.
create or replace function public.rpc_budget_usage(p_month text default null)
returns table (
  id uuid,
  category_id uuid,
  category_name text,
  color text,
  limit_cents bigint,
  spent_cents bigint,
  remaining_cents bigint,
  used_pct numeric
)
language sql stable
set search_path = public
as $$
  select b.id,
         b.category_id,
         c.name as category_name,
         coalesce(c.color, '#64748b') as color,
         b.limit_cents,
         coalesce(s.spent_cents, 0)::bigint as spent_cents,
         (b.limit_cents - coalesce(s.spent_cents, 0))::bigint as remaining_cents,
         round(coalesce(s.spent_cents, 0)::numeric / nullif(b.limit_cents, 0) * 100, 1) as used_pct
  from public.budgets b
  join public.categories c on c.id = b.category_id and c.user_id = b.user_id
  left join lateral (
    select sum(t.amount_cents) as spent_cents
    from public.transactions t
    where t.user_id = b.user_id
      and t.category_id = b.category_id
      and t.type = 'expense'
      and to_char(t.transaction_date, 'YYYY-MM') = b.month
  ) s on true
  where b.user_id = auth.uid()
    and (p_month is null or b.month = p_month)
  order by used_pct desc, category_name;
$$;

-- ---------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY — enabled on every table
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.ai_insights enable row level security;

-- profiles: the row is identified by id, not user_id.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using (id = auth.uid());

-- categories
drop policy if exists "categories_select_own" on public.categories;
create policy "categories_select_own" on public.categories
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "categories_insert_own" on public.categories;
create policy "categories_insert_own" on public.categories
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "categories_update_own" on public.categories;
create policy "categories_update_own" on public.categories
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "categories_delete_own" on public.categories;
create policy "categories_delete_own" on public.categories
  for delete to authenticated using (user_id = auth.uid());

-- transactions
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete to authenticated using (user_id = auth.uid());

-- budgets
drop policy if exists "budgets_select_own" on public.budgets;
create policy "budgets_select_own" on public.budgets
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "budgets_insert_own" on public.budgets;
create policy "budgets_insert_own" on public.budgets
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "budgets_update_own" on public.budgets;
create policy "budgets_update_own" on public.budgets
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "budgets_delete_own" on public.budgets;
create policy "budgets_delete_own" on public.budgets
  for delete to authenticated using (user_id = auth.uid());

-- ai_insights
drop policy if exists "ai_insights_select_own" on public.ai_insights;
create policy "ai_insights_select_own" on public.ai_insights
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "ai_insights_insert_own" on public.ai_insights;
create policy "ai_insights_insert_own" on public.ai_insights
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "ai_insights_update_own" on public.ai_insights;
create policy "ai_insights_update_own" on public.ai_insights
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "ai_insights_delete_own" on public.ai_insights;
create policy "ai_insights_delete_own" on public.ai_insights
  for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 6. NEW USER TRIGGER: profile + default categories
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(coalesce(new.raw_user_meta_data->>'full_name', ''), ''))
  on conflict (id) do nothing;

  insert into public.categories (user_id, name, type, color, is_default)
  select new.id, v.name, v.type, v.color, true
  from (values
    ('Food',           'expense', '#f97316'),
    ('Transport',      'expense', '#0ea5e9'),
    ('Bills',          'expense', '#8b5cf6'),
    ('Rent',           'expense', '#ef4444'),
    ('Shopping',       'expense', '#ec4899'),
    ('Health',         'expense', '#14b8a6'),
    ('Entertainment',  'expense', '#eab308'),
    ('Savings',        'expense', '#22c55e'),
    ('Other',          'expense', '#94a3b8'),
    ('Salary',         'income',  '#16a34a'),
    ('Allowance',      'income',  '#65a30d'),
    ('Other Income',   'income',  '#0d9488')
  ) as v(name, type, color)
  on conflict (user_id, name, type) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles/categories for users who signed up before this schema existed.
insert into public.profiles (id, full_name)
select u.id, nullif(u.raw_user_meta_data->>'full_name', '')
from auth.users u
on conflict (id) do nothing;

insert into public.categories (user_id, name, type, color, is_default)
select u.id, v.name, v.type, v.color, true
from auth.users u
cross join (values
    ('Food',           'expense', '#f97316'),
    ('Transport',      'expense', '#0ea5e9'),
    ('Bills',          'expense', '#8b5cf6'),
    ('Rent',           'expense', '#ef4444'),
    ('Shopping',       'expense', '#ec4899'),
    ('Health',         'expense', '#14b8a6'),
    ('Entertainment',  'expense', '#eab308'),
    ('Savings',        'expense', '#22c55e'),
    ('Other',          'expense', '#94a3b8'),
    ('Salary',         'income',  '#16a34a'),
    ('Allowance',      'income',  '#65a30d'),
    ('Other Income',   'income',  '#0d9488')
) as v(name, type, color)
on conflict (user_id, name, type) do nothing;

-- ---------------------------------------------------------------------------
-- 7. GRANTS
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.categories,
  public.transactions, public.budgets, public.ai_insights to authenticated;
grant select on public.v_monthly_totals_by_category, public.v_monthly_summary to authenticated;
grant execute on function public.rpc_monthly_totals_by_category(text) to authenticated;
grant execute on function public.rpc_monthly_summary(integer) to authenticated;
grant execute on function public.rpc_budget_usage(text) to authenticated;

-- Done. Reload the Supabase schema cache (Settings > API > Reload schema cache)
-- before calling the new RPC functions from the app.
