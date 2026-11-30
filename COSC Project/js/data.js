// Database access layer. Every call is scoped to the signed-in user;
// RLS in schema.sql is the second line of defence.
async function getSessionUser() {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) throw error;
  return data.session?.user ?? null;
}

async function getProfile() {
  const user = await getSessionUser();
  if (!user) return null;
  const { data, error } = await supabaseClient
    .from('profiles').select('id, full_name, currency').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data;
}

async function updateProfile(updates) {
  const user = await getSessionUser();
  if (!user) throw new Error('Please log in first');
  const { data, error } = await supabaseClient
    .from('profiles').update(updates).eq('id', user.id).select().single();
  if (error) throw error;
  return data;
}

async function getCategories() {
  const user = await getSessionUser();
  if (!user) return [];
  const { data, error } = await supabaseClient
    .from('categories').select('*').eq('user_id', user.id)
    .order('type').order('name');
  if (error) throw error;
  return data ?? [];
}

async function createCategory(values) {
  const user = await getSessionUser();
  if (!user) throw new Error('Please log in first');
  const { data, error } = await supabaseClient
    .from('categories').insert({ ...values, user_id: user.id, is_default: false })
    .select().single();
  if (error) throw error;
  return data;
}

async function updateCategory(id, patch) {
  const { data, error } = await supabaseClient
    .from('categories').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

async function deleteCategory(id) {
  const { error } = await supabaseClient.from('categories').delete().eq('id', id);
  if (error) throw error;
}

function escapeLike(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

async function getTransactions(filters = {}) {
  const user = await getSessionUser();
  if (!user) return [];
  const {
    from, to, categoryId, type, keyword,
    sortBy = 'transaction_date', sortDir = 'desc', limit = 250,
  } = filters;

  let query = supabaseClient.from('transactions')
    .select('id, user_id, category_id, type, amount_cents, transaction_date, note, created_at')
    .eq('user_id', user.id);
  if (from) query = query.gte('transaction_date', from);
  if (to) query = query.lte('transaction_date', to);
  if (categoryId) query = query.eq('category_id', categoryId);
  if (type) query = query.eq('type', type);
  if (keyword) query = query.ilike('note', `%${escapeLike(keyword)}%`);

  query = query.order(sortBy, { ascending: sortDir === 'asc' });
  if (sortBy === 'transaction_date') query = query.order('created_at', { ascending: false });

  const { data, error } = await query.limit(limit);
  if (error) throw error;
  return data ?? [];
}

async function saveTransaction(values, id = null) {
  const user = await getSessionUser();
  if (!user) throw new Error('Please log in first');
  const payload = { ...values, user_id: user.id };
  const query = id
    ? supabaseClient.from('transactions').update(payload).eq('id', id).select().single()
    : supabaseClient.from('transactions').insert(payload).select().single();
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function deleteTransaction(id) {
  const { error } = await supabaseClient.from('transactions').delete().eq('id', id);
  if (error) throw error;
}

async function getMonthlySummary(months = 6) {
  const { data, error } = await supabaseClient.rpc('rpc_monthly_summary', { p_months: months });
  if (error) throw error;
  return data ?? [];
}

async function getMonthlyByCategory(month) {
  const { data, error } = await supabaseClient.rpc('rpc_monthly_totals_by_category', { p_month: month });
  if (error) throw error;
  return data ?? [];
}

async function getBudgetUsage(month) {
  const { data, error } = await supabaseClient.rpc('rpc_budget_usage', { p_month: month });
  if (error) throw error;
  return data ?? [];
}

async function saveBudget(values) {
  const user = await getSessionUser();
  if (!user) throw new Error('Please log in first');
  const payload = { ...values, user_id: user.id };
  const { data, error } = await supabaseClient
    .from('budgets').upsert(payload, { onConflict: 'user_id,category_id,month' })
    .select().single();
  if (error) throw error;
  return data;
}

async function deleteBudget(id) {
  const { error } = await supabaseClient.from('budgets').delete().eq('id', id);
  if (error) throw error;
}

async function getInsights(limit = 30) {
  const user = await getSessionUser();
  if (!user) return [];
  const { data, error } = await supabaseClient
    .from('ai_insights').select('*').eq('user_id', user.id)
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data ?? [];
}

async function deleteInsight(id) {
  const { error } = await supabaseClient.from('ai_insights').delete().eq('id', id);
  if (error) throw error;
}

// All AI features call Edge Functions through this one helper.
async function callAiFunction(functionName, body, loginMessage = 'Please log in before using AI.') {
  const user = await getSessionUser();
  if (!user) throw new Error(loginMessage);

  const { data, error } = await supabaseClient.functions.invoke(functionName, { body });
  if (error) {
    let message = error.message || 'The AI request failed.';
    let responseBody = '';
    if (error.context instanceof Response) {
      try {
        responseBody = await error.context.clone().text();
        const details = JSON.parse(responseBody);
        if (details?.error) message = details.error;
      } catch { /* the body is not JSON; keep the original message */ }
    }
    const failure = new Error(message);
    failure.status = error.context?.status ?? error.status ?? null;
    failure.body = responseBody;
    console.error(`${functionName} request failed:`, { status: failure.status, message, body: responseBody, error });
    throw failure;
  }
  return data;
}

async function askAI(body) {
  return callAiFunction('explain-spending', body, 'Please log in before asking AI.');
}

async function suggestCategory(description) {
  return callAiFunction('categorize-expense', { description });
}

async function getBudgetAdvice(periodStart, periodEnd) {
  return callAiFunction('budget-advice', { period_start: periodStart, period_end: periodEnd });
}

function aiErrorMessage(error) {
  const raw = String(error?.message ?? error ?? '').trim();
  if (!navigator.onLine || /failed to fetch|load failed|networkerror|functionsfetcherror|failed to send a request to the edge function/i.test(raw)) {
    return 'AI features need an internet connection';
  }
  return raw || 'The AI request failed. Please try again.';
}
