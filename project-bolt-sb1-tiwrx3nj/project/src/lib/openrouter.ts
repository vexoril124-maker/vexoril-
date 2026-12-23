import type { ModelOption } from './types';

export interface ChatStreamCallbacks {
  onToken: (text: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

const FALLBACK_MODELS: ModelOption[] = [
  {
    id: 'openai/gpt-4o-mini',
    name: 'GPT-4o mini',
    description: 'Fast, affordable model for everyday tasks.',
    contextLength: 128000,
    promptPrice: 0.00000015,
    completionPrice: 0.0000006,
  },
  {
    id: 'openai/gpt-4o',
    name: 'GPT-4o',
    description: 'OpenAI flagship model for complex tasks.',
    contextLength: 128000,
    promptPrice: 0.0000025,
    completionPrice: 0.00001,
  },
  {
    id: 'anthropic/claude-3.5-sonnet',
    name: 'Claude 3.5 Sonnet',
    description: 'Anthropic model known for strong reasoning and writing.',
    contextLength: 200000,
    promptPrice: 0.000003,
    completionPrice: 0.000015,
  },
  {
    id: 'google/gemini-2.0-flash-001',
    name: 'Gemini 2.0 Flash',
    description: 'Google fast multimodal model with a large context window.',
    contextLength: 1000000,
    promptPrice: 0.0000001,
    completionPrice: 0.0000004,
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct',
    name: 'Llama 3.3 70B Instruct',
    description: 'Open-weights model from Meta, good general performance.',
    contextLength: 131072,
    promptPrice: 0.00000012,
    completionPrice: 0.0000003,
  },
  {
    id: 'deepseek/deepseek-chat',
    name: 'DeepSeek V3',
    description: 'Cost-effective model with strong coding capability.',
    contextLength: 163840,
    promptPrice: 0.00000027,
    completionPrice: 0.0000011,
  },
];

function formatPrice(price: number | null): string {
  if (price === null) return '';
  const perMillion = price * 1_000_000;
  return `$${perMillion.toFixed(2)}/M`;
}

export function describeModel(model: ModelOption): string {
  const parts: string[] = [];
  if (model.contextLength) {
    parts.push(`${Math.round(model.contextLength / 1000)}K context`);
  }
  if (model.promptPrice !== null) {
    parts.push(`${formatPrice(model.promptPrice)} in`);
  }
  if (model.completionPrice !== null) {
    parts.push(`${formatPrice(model.completionPrice)} out`);
  }
  return parts.join(' · ');
}

export const DEFAULT_MODEL_ID = 'openai/gpt-4o-mini';

export function getFallbackModels(): ModelOption[] {
  return FALLBACK_MODELS;
}

export async function fetchModels(): Promise<{ models: ModelOption[]; usedFallback: boolean }> {
  const { functionAuthHeaders, functionsUrl } = await import('./supabase');
  try {
    const res = await fetch(functionsUrl('models'), {
      headers: await functionAuthHeaders(),
    });
    if (!res.ok) {
      return { models: FALLBACK_MODELS, usedFallback: true };
    }
    const data = await res.json();
    const rawList = Array.isArray(data?.data) ? data.data : null;
    if (!rawList || rawList.length === 0) {
      return { models: FALLBACK_MODELS, usedFallback: true };
    }
    interface RawModel {
      id?: string;
      name?: string;
      description?: string;
      context_length?: number;
      pricing?: { prompt?: string; completion?: string };
    }
    const models: ModelOption[] = rawList.map((m: RawModel) => ({
      id: String(m.id ?? ''),
      name: String(m.name ?? m.id ?? 'Unknown model'),
      description: String(m.description ?? ''),
      contextLength: typeof m.context_length === 'number' ? m.context_length : null,
      promptPrice:
        typeof m?.pricing?.prompt === 'string' && m.pricing.prompt !== '-1'
          ? parseFloat(m.pricing.prompt)
          : null,
      completionPrice:
        typeof m?.pricing?.completion === 'string' && m.pricing.completion !== '-1'
          ? parseFloat(m.pricing.completion)
          : null,
    })).filter((m: ModelOption) => m.id);
    if (models.length === 0) {
      return { models: FALLBACK_MODELS, usedFallback: true };
    }
    models.sort((a, b) => a.name.localeCompare(b.name));
    return { models, usedFallback: false };
  } catch {
    return { models: FALLBACK_MODELS, usedFallback: true };
  }
}

export async function streamChat(
  params: { model: string; messages: { role: string; content: string }[] },
  callbacks: ChatStreamCallbacks,
  signal: AbortSignal,
): Promise<void> {
  const { functionAuthHeaders, functionsUrl } = await import('./supabase');
  try {
    const res = await fetch(functionsUrl('chat'), {
      method: 'POST',
      headers: await functionAuthHeaders(),
      body: JSON.stringify({ ...params, stream: true }),
      signal,
    });

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.error) message = err.error;
      } catch {
        /* keep default */
      }
      callbacks.onError(message);
      return;
    }
    if (!res.body) {
      callbacks.onError('No response stream received');
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let gotAny = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') {
          callbacks.onDone();
          return;
        }
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            gotAny = true;
            callbacks.onToken(delta);
          }
          if (parsed?.error?.message) {
            callbacks.onError(String(parsed.error.message));
            return;
          }
        } catch {
          /* skip malformed chunk */
        }
      }
    }
    if (gotAny) {
      callbacks.onDone();
    } else {
      callbacks.onError('The model returned an empty response');
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    callbacks.onError(err instanceof Error ? err.message : 'Connection error');
  }
}
