// Edge Function: budget-advice. Gives three practical suggestions from a compact spending summary.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { askClaude, LlmError } from '../_shared/llm.ts';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MS_PER_DAY = 86_400_000;
const MAX_RANGE_DAYS = 366;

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

function rangeLengthDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / MS_PER_DAY) + 1;
}

function toCents(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed. Use POST.' }, 405);

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'Please log in again.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) return json({ error: 'Server is not configured.' }, 500);

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(authHeader.slice(7));
  if (authError || !authData?.user) return json({ error: 'Please log in again.' }, 401);
  const userId = authData.user.id;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be JSON.' }, 400);
  }
  const now = new Date();
  const periodStart = body.period_start ?? `${now.toISOString().slice(0, 7)}-01`;
  const periodEnd = body.period_end ?? now.toISOString().slice(0, 10);
  if (!isIsoDate(periodStart) || !isIsoDate(periodEnd)) {
    return json({ error: 'Dates must be valid YYYY-MM-DD values.' }, 400);
  }
  if (periodStart > periodEnd || rangeLengthDays(periodStart, periodEnd) > MAX_RANGE_DAYS) {
    return json({ error: 'Choose a valid period of one year or less.' }, 400);
  }

  const [txRes, categoriesRes, budgetsRes, profileRes] = await Promise.all([
    supabase.from('transactions').select('type, amount_cents, category_id, transaction_date')
      .gte('transaction_date', periodStart).lte('transaction_date', periodEnd),
    supabase.from('categories').select('id, name').eq('user_id', userId),
    supabase.from('budgets').select('category_id, limit_cents, month').eq('user_id', userId),
    supabase.from('profiles').select('currency').eq('id', userId).maybeSingle(),
  ]);
  const firstError = [txRes.error, categoriesRes.error, budgetsRes.error, profileRes.error].find((e) => e !== null);
  if (firstError) return json({ error: 'Could not read your financial data. Please try again.' }, 500);

  const categoryNames = new Map<string, string>(
    (categoriesRes.data ?? []).map((row: Row) => [String(row.id), String(row.name)]),
  );
  const spentByCategory = new Map<string, number>();
  let totalExpense = 0;
  for (const row of (txRes.data ?? []) as Row[]) {
    if (row.type !== 'expense') continue;
    const cents = toCents(row.amount_cents);
    totalExpense += cents;
    const name = categoryNames.get(String(row.category_id)) ?? 'Uncategorized';
    spentByCategory.set(name, (spentByCategory.get(name) ?? 0) + cents);
  }

  const summary = {
    currency: (profileRes.data?.currency as string) || 'USD',
    period: { start: periodStart, end: periodEnd, days: rangeLengthDays(periodStart, periodEnd) },
    total_expense_cents: totalExpense,
    by_category: [...spentByCategory.entries()]
      .map(([category, spent_cents]) => ({ category, spent_cents }))
      .sort((a, b) => b.spent_cents - a.spent_cents)
      .slice(0, 10),
    budgets: (budgetsRes.data ?? []).map((row: Row) => ({
      category: categoryNames.get(String(row.category_id)) ?? 'Uncategorized',
      month: row.month,
      limit_cents: toCents(row.limit_cents),
    })).slice(0, 20),
  };

  const systemPrompt = 'You give practical personal finance suggestions. Reply with exactly 3 short lines, no numbering or bullets, each under 15 words. Use only the provided amounts, categories, and dates. No names or account details.';
  const userPrompt = `Spending summary (JSON, amounts in cents):\n${JSON.stringify(summary)}`;

  try {
    const text = await askClaude({
      model: 'claude-sonnet-5-5',
      systemPrompt,
      userPrompt,
      maxTokens: 300,
    });
    const advice = text.split('\n')
      .map((line) => line.trim().replace(/^[\d\-•.)\s]+/, ''))
      .filter(Boolean)
      .slice(0, 3);
    while (advice.length < 3) advice.push('Review small purchases for easy savings.');
    return json({ advice });
  } catch (error) {
    const message = error instanceof LlmError ? error.message : 'The AI request failed. Please try again.';
    return json({ error: message }, 500);
  }
}

Deno.serve(async (req: Request) => {
  try {
    return await handleRequest(req);
  } catch (error) {
    console.error('budget-advice failed:', error instanceof Error ? error.message : String(error));
    return json({ error: 'The AI request failed. Please try again.' }, 500);
  }
});
