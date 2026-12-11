import { config } from '../config.ts';

/**
 * A small Google Gemini client: one REST call (generateContent) that returns JSON
 * matching a schema, with optional images. Used only when GEMINI_API_KEY is set,
 * and every caller has a non-AI fallback, so a missing key, an outage or a
 * free-tier rate limit never stops anyone from using the app.
 *
 * Model choice: GEMINI_MODEL if set; otherwise the newest Flash models are tried
 * in turn (a retired model returns 404, a used-up free quota 429) and the first
 * that answers is remembered.
 */

/** A photo or a short video, sent inline (the whole request must stay under 20 MB). */
export interface GeminiImage {
  data: Buffer;
  mime: string;
}
export type GeminiPart = string | GeminiImage;

const AUTO_MODELS = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];

const state = {
  model: null as string | null,
  lastError: null as string | null,
  /** Set if the API refuses responseJsonSchema; the schema then goes in the prompt instead. */
  schemaInPrompt: false,
};

export const geminiEnabled = () => Boolean(config.gemini.apiKey);
export const geminiStatus = () => ({ enabled: geminiEnabled(), model: config.gemini.model || state.model, lastError: state.lastError });

class GeminiError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
  /** Worth trying another model: this one is gone, busy or out of free quota. */
  get tryNextModel() {
    return [404, 429, 500, 503].includes(this.status);
  }
}

function models() {
  if (config.gemini.model) return [config.gemini.model];
  return state.model ? [state.model, ...AUTO_MODELS.filter((m) => m !== state.model)] : AUTO_MODELS;
}

async function post(model: string, body: unknown, timeoutMs: number) {
  const res = await fetch(`${config.gemini.apiBase}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.gemini.apiKey },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? text;
    } catch { /* not JSON */ }
    throw new GeminiError(`HTTP ${res.status}: ${msg.replace(/\s+/g, ' ').slice(0, 200)}`, res.status);
  }
  return JSON.parse(text) as {
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
}

/** JSON from the answer, tolerating a stray code fence. */
function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new GeminiError('answer was not JSON');
  }
}

async function generate(model: string, system: string, parts: object[], schema: object, timeoutMs: number): Promise<unknown> {
  const inPrompt = state.schemaInPrompt;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{
      role: 'user',
      parts: inPrompt ? [...parts, { text: `Reply with JSON only, matching this JSON Schema:\n${JSON.stringify(schema)}` }] : parts,
    }],
    generationConfig: { responseMimeType: 'application/json', ...(inPrompt ? {} : { responseJsonSchema: schema }) },
  };
  let out;
  try {
    out = await post(model, body, timeoutMs);
  } catch (e) {
    if (!inPrompt && e instanceof GeminiError && e.status === 400 && /schema/i.test(e.message)) {
      state.schemaInPrompt = true;
      return generate(model, system, parts, schema, timeoutMs);
    }
    throw e;
  }
  if (out.promptFeedback?.blockReason) throw new GeminiError(`request blocked (${out.promptFeedback.blockReason})`);
  const cand = out.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
  if (!text) throw new GeminiError(`empty answer (${cand?.finishReason ?? 'no candidates'})`);
  return readJson(text);
}

/**
 * Ask Gemini for JSON. Strings become text parts and images become inline image
 * parts, in the order given. Throws if Gemini is not configured or every model fails;
 * callers fall back to their non-AI path.
 */
export async function geminiJson<T>(opts: { system: string; parts: GeminiPart[]; schema: object; timeoutMs?: number }): Promise<{ data: T; model: string }> {
  if (!geminiEnabled()) throw new Error('Gemini is not configured');
  const parts = opts.parts.map((p) =>
    typeof p === 'string' ? { text: p } : { inlineData: { mimeType: p.mime, data: p.data.toString('base64') } },
  );
  const errors: string[] = [];
  for (const model of models()) {
    try {
      const data = (await generate(model, opts.system, parts, opts.schema, opts.timeoutMs ?? 20_000)) as T;
      state.model = model;
      state.lastError = null;
      return { data, model };
    } catch (e) {
      const err = e as Error;
      errors.push(`${model}: ${err.name === 'TimeoutError' ? 'timed out' : err.message}`);
      if (!(err instanceof GeminiError && err.tryNextModel)) break;
    }
  }
  state.lastError = errors.at(-1) ?? 'unknown error';
  throw new Error(errors.join(' | '));
}

/** A string field the model may leave empty. */
export const nullableString = (description: string) => ({ type: ['string', 'null'], description });
