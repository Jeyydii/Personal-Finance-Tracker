// Edge Function: categorize-expense. Suggests one existing category for a note.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { askClaude, LlmError } from '../_shared/llm.ts';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Row = Record<string, unknown>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed. Use POST.' }, 405);

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Please log in again.' }, 401);
  }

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
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!description) return json({ error: 'Enter a description first.' }, 400);
  if (description.length > 120) return json({ error: 'Description must be 120 characters or fewer.' }, 400);

  const { data, error } = await supabase
    .from('categories')
    .select('name')
    .eq('user_id', userId)
    .order('type')
    .order('name');
  if (error) return json({ error: 'Could not read your categories. Please try again.' }, 500);

  const names = [...new Set((data ?? []).map((row: Row) => String(row.name).trim()).filter(Boolean))].slice(0, 50);
  if (!names.length) return json({ error: 'Add a category before using AI suggestions.' }, 400);

  const systemPrompt = 'You categorize personal expenses. Reply with exactly one category name from the provided list and nothing else. Never invent a category.';
  const userPrompt = `Description: ${description}\nAvailable categories: ${names.join(', ')}`;

  try {
    const text = await askClaude({
      model: 'claude-haiku-5-5',
      systemPrompt,
      userPrompt,
      maxTokens: 128,
    });
    const cleaned = text.trim().replace(/^["']|["']$/g, '').split('\n')[0].trim().toLowerCase();
    const match = names.find((name) => name.toLowerCase() === cleaned)
      ?? names.find((name) => cleaned.includes(name.toLowerCase()) || name.toLowerCase().includes(cleaned))
      ?? names.find((name) => name.toLowerCase() === 'other')
      ?? names[0];
    return json({ category: match });
  } catch (error) {
    const message = error instanceof LlmError ? error.message : 'The AI request failed. Please try again.';
    return json({ error: message }, 500);
  }
}

Deno.serve(async (req: Request) => {
  try {
    return await handleRequest(req);
  } catch (error) {
    console.error('categorize-expense failed:', error instanceof Error ? error.message : String(error));
    return json({ error: 'The AI request failed. Please try again.' }, 500);
  }
});
