-- ============================================================================
-- Personal Finance Insight Tracker — demo seed data
-- Safe to re-run: every INSERT uses ON CONFLICT DO NOTHING.
-- Demo login: demo@example.com / Password123!
-- ============================================================================

set search_path to public, extensions;

-- 1. Demo auth user (email is pre-confirmed so password login works immediately)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'demo@example.com',
  crypt('Password123!', gen_salt('bf')),
  now(), '{"full_name":"Demo User"}'::jsonb, now(), now(), '', '', '', ''
) on conflict (id) do nothing;

insert into auth.identities (
  id, user_id, identity_data, provider, provider_id,
  last_sign_in_at, created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000001',
  '{"sub":"00000000-0000-4000-8000-000000000001","email":"demo@example.com","email_verified":true}'::jsonb,
  'email', '00000000-0000-4000-8000-000000000001', now(), now(), now()
) on conflict do nothing;

-- 2. Profile and default categories (the signup trigger also creates these)
insert into public.profiles (id, full_name, currency)
values ('00000000-0000-4000-8000-000000000001', 'Demo User', 'USD')
on conflict (id) do nothing;

insert into public.categories (user_id, name, type, color, is_default)
select '00000000-0000-4000-8000-000000000001'::uuid, v.name, v.type, v.color, true
from (values
  ('Food', 'expense', '#f97316'), ('Transport', 'expense', '#0ea5e9'),
  ('Bills', 'expense', '#8b5cf6'), ('Rent', 'expense', '#ef4444'),
  ('Shopping', 'expense', '#ec4899'), ('Health', 'expense', '#14b8a6'),
  ('Entertainment', 'expense', '#eab308'), ('Savings', 'expense', '#22c55e'),
  ('Other', 'expense', '#94a3b8'), ('Salary', 'income', '#16a34a'),
  ('Allowance', 'income', '#65a30d'), ('Other Income', 'income', '#0d9488')
) as v(name, type, color)
on conflict (user_id, name, type) do nothing;

-- 3. Six months of regular transactions
with seeds(category_name, tx_type, amount_cents, day_of_month, note) as (
  values
    ('Salary',        'income',  320000, 1,  'Monthly salary'),
    ('Allowance',     'income',   25000, 15, 'Side allowance'),
    ('Rent',          'expense',  95000, 2,  'Apartment rent'),
    ('Food',          'expense',  42000, 5,  'Groceries and dining'),
    ('Transport',     'expense',  18000, 8,  'Transport'),
    ('Bills',         'expense',  24000, 10, 'Utilities'),
    ('Shopping',      'expense',  15000, 18, 'Shopping'),
    ('Entertainment', 'expense',   9000, 22, 'Entertainment'),
    ('Health',        'expense',   7000, 24, 'Health'),
    ('Savings',       'expense',  20000, 26, 'Savings transfer')
)
insert into public.transactions (user_id, category_id, type, amount_cents, transaction_date, note)
select
  '00000000-0000-4000-8000-000000000001'::uuid,
  c.id,
  s.tx_type,
  (s.amount_cents + ((6 - g.n) * 137))::bigint,
  least(
    (date_trunc('month', current_date) - (g.n * interval '1 month') + ((s.day_of_month - 1) || ' days')::interval)::date,
    current_date
  ),
  s.note
from generate_series(5, 0, -1) as g(n)
cross join seeds s
join public.categories c
  on c.user_id = '00000000-0000-4000-8000-000000000001'::uuid
 and c.name = s.category_name
 and c.type = s.tx_type
on conflict do nothing;

-- 4. Extra spending this month so the AI has a real story to explain
with extra(category_name, amount_cents, day_of_month, note) as (
  values
    ('Shopping', 48000, 12, 'New laptop'),
    ('Food',     26500, 14, 'Dinner with friends'),
    ('Bills',    15500, 16, 'Aircon repair'),
    ('Entertainment', 12000, 19, 'Concert tickets')
)
insert into public.transactions (user_id, category_id, type, amount_cents, transaction_date, note)
select
  '00000000-0000-4000-8000-000000000001'::uuid,
  c.id,
  'expense',
  e.amount_cents,
  least(
    (date_trunc('month', current_date) + ((e.day_of_month - 1) || ' days')::interval)::date,
    current_date
  ),
  e.note
from extra e
join public.categories c
  on c.user_id = '00000000-0000-4000-8000-000000000001'::uuid
 and c.name = e.category_name
 and c.type = 'expense'
on conflict do nothing;

-- 5. Budgets for the current month
insert into public.budgets (user_id, category_id, month, limit_cents)
select '00000000-0000-4000-8000-000000000001'::uuid, c.id,
       to_char(current_date, 'YYYY-MM'), v.limit_cents
from (values
  ('Rent', 100000), ('Food', 60000), ('Transport', 25000),
  ('Bills', 35000), ('Shopping', 30000), ('Entertainment', 15000)
) as v(name, limit_cents)
join public.categories c
  on c.user_id = '00000000-0000-4000-8000-000000000001'::uuid
 and c.name = v.name
 and c.type = 'expense'
on conflict (user_id, category_id, month) do nothing;

-- 6. One sample saved AI insight
insert into public.ai_insights (user_id, question, answer, period_start, period_end)
values (
  '00000000-0000-4000-8000-000000000001'::uuid,
  'Explain my spending this month',
  'This month your largest expense is Rent, which is stable compared with previous months. Food and Shopping are higher than usual because of a few larger one-off purchases. Your other regular categories are close to their normal levels.',
  date_trunc('month', current_date)::date,
  current_date
)
on conflict do nothing;
