// ============================================================================
// Supabase Edge Function: explain-spending
// Verifies the caller's JWT, reads only that user's data through RLS, builds a
// compact summary, and sends ONLY that summary to Anthropic Claude.
// Secret: ANTHROPIC_API_KEY (set with `supabase secrets set`). Never returned.
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { askClaude, LlmError } from '../_shared/llm.ts';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SYSTEM_PROMPT = `You are a friendly personal finance assistant. Using only the data provided, write 3-5 short sentences. Cover the top spending categories, how spending changed versus the previous period, and whether spending is within the stated budgets. All amounts are integer cents; convert them to ordinary currency amounts and state the currency code. Be specific, encouraging, and practical. Do not invent data or give investment, tax, or legal advice.`;

const DAILY_QUESTION_LIMIT = 20;
const MAX_RANGE_DAYS = 366;
const MS_PER_DAY = 86_400_000;

type Row = Record<string, unknown>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00.000Z`) + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

function rangeLengthDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / MS_PER_DAY) + 1;
}

function toCents(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function changePct(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function sumByType(rows: Row[], type: string): number {
  return rows.reduce((sum, r) => (r.type === type ? sum + toCents(r.amount_cents) : sum), 0);
}

function monthKeys(start: string, end: string): string[] {
  const months = new Set<string>();
  let cursor = `${start.slice(0, 7)}-01`;
  while (cursor <= end) {
    months.add(cursor.slice(0, 7));
    const d = new Date(`${cursor}T00:00:00.000Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    cursor = d.toISOString().slice(0, 10);
  }
  return [...months];
}

async function handleRequest(req: Request): Promise<Response> {
  // 1. CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed. Use POST.' }, 405);
  }

  // 2. Authenticate from the JWT. All queries below run as this user (RLS).
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Missing authorization token. Please log in again.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) {
    return json({ error: 'Server is not configured.' }, 500);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabase.auth.getUser(authHeader.slice(7));
  if (authError || !authData?.user) {
    return json({ error: 'Invalid or expired session. Please log in again.' }, 401);
  }
  const userId = authData.user.id;

  // 3. Validate input
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be JSON.' }, 400);
  }

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) return json({ error: 'Please enter a question.' }, 400);
  if (question.length > 500) return json({ error: 'Question must be 500 characters or fewer.' }, 400);

  const now = new Date();
  const defaultStart = `${now.toISOString().slice(0, 7)}-01`;
  const defaultEnd = now.toISOString().slice(0, 10);
  const periodStart = body.period_start ?? defaultStart;
  const periodEnd = body.period_end ?? defaultEnd;

  if (!isIsoDate(periodStart) || !isIsoDate(periodEnd)) {
    return json({ error: 'Dates must be valid YYYY-MM-DD values.' }, 400);
  }
  if (periodStart > periodEnd) {
    return json({ error: 'Start date must be on or before end date.' }, 400);
  }
  if (rangeLengthDays(periodStart, periodEnd) > MAX_RANGE_DAYS) {
    return json({ error: 'Please choose a period of one year or less.' }, 400);
  }

  // 4. Daily limit, counted from saved insights (UTC day boundary)
  const todayStart = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
  const { count, error: countError } = await supabase
    .from('ai_insights')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', todayStart);

  if (countError) {
    return json({ error: 'Could not check your question limit. Please try again.' }, 500);
  }
  if ((count ?? 0) >= DAILY_QUESTION_LIMIT) {
    return json({ error: 'You have reached the 20 question daily limit. Come back tomorrow.' }, 429);
  }

  // 5. Previous period of equal length
  const days = rangeLengthDays(periodStart, periodEnd);
  const previousEnd = addDays(periodStart, -1);
  const previousStart = addDays(previousEnd, -(days - 1));

  const selectFields = 'type, amount_cents, transaction_date, category_id';
  const [currentRes, previousRes, categoriesRes, budgetsRes, profileRes] = await Promise.all([
    supabase.from('transactions').select(selectFields)
      .gte('transaction_date', periodStart).lte('transaction_date', periodEnd)
      .order('transaction_date', { ascending: true }),
    supabase.from('transactions').select(selectFields)
      .gte('transaction_date', previousStart).lte('transaction_date', previousEnd),
    supabase.from('categories').select('id, name, type, color'),
    supabase.from('budgets').select('id, category_id, month, limit_cents')
      .in('month', monthKeys(periodStart, periodEnd)),
    supabase.from('profiles').select('currency').eq('id', userId).maybeSingle(),
  ]);

  const firstError = [currentRes.error, previousRes.error, categoriesRes.error, budgetsRes.error, profileRes.error]
    .find((e) => e !== null);
  if (firstError) {
    return json({ error: 'Could not read your financial data. Please try again.' }, 500);
  }

  const currentRows = (currentRes.data ?? []) as Row[];
  const previousRows = (previousRes.data ?? []) as Row[];
  const categories = (categoriesRes.data ?? []) as Row[];
  const budgets = (budgetsRes.data ?? []) as Row[];
  const currency = (profileRes.data?.currency as string) || 'USD';

  const categoryNames = new Map<string, string>(
    categories.map((c) => [String(c.id), String(c.name)]),
  );

  // 6. Compact summary — no raw database dumps leave this function.
  const currentIncome = sumByType(currentRows, 'income');
  const currentExpense = sumByType(currentRows, 'expense');
  const previousIncome = sumByType(previousRows, 'income');
  const previousExpense = sumByType(previousRows, 'expense');

  const byCategory = new Map<string, {
    name: string; type: string; current: number; previous: number;
  }>();
  for (const [rows, field] of [[currentRows, 'current'], [previousRows, 'previous']] as const) {
    for (const row of rows) {
      const key = String(row.category_id ?? 'uncategorized');
      const entry = byCategory.get(key) ?? {
        name: categoryNames.get(key) ?? 'Uncategorized',
        type: String(row.type),
        current: 0,
        previous: 0,
      };
      entry[field] += toCents(row.amount_cents);
      byCategory.set(key, entry);
    }
  }

  const categoryTotals = [...byCategory.values()]
    .map((c) => ({
      category: c.name,
      type: c.type,
      current_cents: c.current,
      previous_cents: c.previous,
      change_pct: changePct(c.current, c.previous),
      share_of_current_expenses_pct: c.type === 'expense' && currentExpense > 0
        ? Math.round((c.current / currentExpense) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.current_cents - a.current_cents);

  const spentByCategory = new Map<string, number>();
  for (const row of currentRows) {
    if (row.type !== 'expense') continue;
    const key = String(row.category_id ?? 'uncategorized');
    spentByCategory.set(key, (spentByCategory.get(key) ?? 0) + toCents(row.amount_cents));
  }

  const budgetUsage = budgets.map((b) => {
    const limit = toCents(b.limit_cents);
    const spent = spentByCategory.get(String(b.category_id)) ?? 0;
    return {
      category: categoryNames.get(String(b.category_id)) ?? 'Uncategorized',
      budget_month: b.month,
      limit_cents: limit,
      spent_cents: spent,
      used_pct: limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0,
      over_budget: spent > limit,
    };
  }).sort((a, b) => b.used_pct - a.used_pct);

  const topExpenses = currentRows
    .filter((r) => r.type === 'expense')
    .sort((a, b) => toCents(b.amount_cents) - toCents(a.amount_cents))
    .slice(0, 5)
    .map((r) => ({
      category: categoryNames.get(String(r.category_id ?? '')) ?? 'Uncategorized',
      amount_cents: toCents(r.amount_cents),
      date: r.transaction_date,
    }));

  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const weekdayTotals = weekdays.map((name, index) => ({
    weekday: name,
    expense_cents: currentRows.reduce((sum, r) => {
      const day = new Date(`${String(r.transaction_date)}T00:00:00.000Z`).getUTCDay();
      return r.type === 'expense' && day === index ? sum + toCents(r.amount_cents) : sum;
    }, 0),
  }));

  const summary = {
    currency,
    period: { start: periodStart, end: periodEnd, days },
    previous_period: { start: previousStart, end: previousEnd, days },
    current: {
      income_cents: currentIncome,
      expense_cents: currentExpense,
      net_cents: currentIncome - currentExpense,
      savings_rate_pct: currentIncome > 0
        ? Math.round(((currentIncome - currentExpense) / currentIncome) * 1000) / 10 : null,
      transaction_count: currentRows.length,
    },
    previous: {
      income_cents: previousIncome,
      expense_cents: previousExpense,
      net_cents: previousIncome - previousExpense,
      transaction_count: previousRows.length,
    },
    change: {
      income_pct: changePct(currentIncome, previousIncome),
      expense_pct: changePct(currentExpense, previousExpense),
      net_cents_difference: (currentIncome - currentExpense) - (previousIncome - previousExpense),
    },
    by_category: categoryTotals,
    budgets: budgetUsage,
    top_expenses: topExpenses,
    spending_by_weekday: weekdayTotals,
    data_note: currentRows.length === 0
      ? 'No transactions were recorded in the selected period. Do not invent numbers.'
      : previousRows.length === 0
        ? 'No transactions were recorded in the previous comparison period.'
        : 'All figures are in cents of the stated currency.',
  };

  // 7. Call the shared Claude helper with the compact summary only
  let answer = '';
  try {
    answer = await askClaude({
      model: 'claude-sonnet-5-5',
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: `Question: ${question}\n\nData summary (JSON, amounts in cents):\n${JSON.stringify(summary)}`,
      maxTokens: 450,
    });
  } catch (error) {
    const message = error instanceof LlmError ? error.message : 'The AI request failed. Please try again.';
    return json({ error: message }, 500);
  }

  // 8. Save every successful question and answer
  const { error: saveError } = await supabase.from('ai_insights').insert({
    user_id: userId,
    question,
    answer,
    period_start: periodStart,
    period_end: periodEnd,
  });
  if (saveError) {
    console.error('Could not save insight:', saveError.message);
    return json({ error: 'Answer generated but could not be saved to history.' }, 500);
  }

  return json({ answer });
}

// Catch unexpected crashes so the browser always gets JSON with CORS headers.
Deno.serve(async (req: Request) => {
  try {
    return await handleRequest(req);
  } catch (error) {
    console.error('explain-spending failed:', error instanceof Error ? error.message : String(error));
    return json({ error: 'The AI service is unavailable right now. Please try again.' }, 500);
  }
});
