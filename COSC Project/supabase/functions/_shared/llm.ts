// Shared Claude helper. Every AI feature calls askClaude so the provider can be
// changed in one file. The ANTHROPIC_API_KEY secret is read here and never logged.

export type ClaudePrompt = {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
};

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmError';
  }
}

function friendlyMessage(status: number, details: string): string {
  const text = details.toLowerCase();
  if (status === 400 && text.includes('credit balance')) return 'The AI account has no credit left';
  if (status === 400 && text.includes('model')) return 'The AI model name is invalid';
  if (status === 401) return 'The AI key is invalid';
  if (status === 429) return 'Too many requests, try again shortly';
  return 'The AI request failed. Please try again.';
}

export async function askClaude({
  model,
  systemPrompt,
  userPrompt,
  maxTokens,
}: ClaudePrompt): Promise<string> {
  if (!model.trim() || !systemPrompt.trim() || !userPrompt.trim() || !Number.isFinite(maxTokens) || maxTokens < 1) {
    throw new LlmError('The AI request failed. Please try again.');
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) throw new LlmError('The AI key is invalid');

  let response: Response;
  try {
    response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
  } catch {
    console.error('Claude request failed:', {
      status: 0,
      errorType: 'network',
      errorMessage: 'Request failed',
    });
    throw new LlmError('The AI request failed. Please try again.');
  }

  if (!response.ok) {
    let details: { error?: { type?: string; message?: string } } = {};
    try {
      details = await response.json() as { error?: { type?: string; message?: string } };
    } catch {
      details = {};
    }
    const errorType = details.error?.type ?? 'unknown';
    const errorMessage = details.error?.message ?? '(no message)';
    console.error('Claude request failed:', {
      status: response.status,
      errorType,
      errorMessage,
    });
    throw new LlmError(friendlyMessage(response.status, `${errorType} ${errorMessage}`));
  }

  let payload: { content?: { type?: string; text?: string }[] } = {};
  try {
    payload = await response.json() as { content?: { type?: string; text?: string }[] };
  } catch {
    throw new LlmError('The AI request failed. Please try again.');
  }

  const text = (payload.content ?? [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text ?? '')
    .join('\n')
    .trim();
  if (!text) throw new LlmError('The AI request failed. Please try again.');
  return text;
}
