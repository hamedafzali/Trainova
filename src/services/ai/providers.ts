// AI providers besides Mistral: Gemini and Groq, both through their
// OpenAI-style chat API (the same setup as the news-feed project). Which
// providers are used, and in what order, comes from LLM_PROVIDERS
// ("gemini,groq,mistral"); a provider without a key is skipped. Empty means
// every provider that has a key, Gemini first. chatComplete (mistralClient.ts)
// walks that chain and moves on when one is rate limited, refuses (no budget,
// bad key) or is down, so one free tier running out doesn't stop the AI.

export type Provider = "gemini" | "groq" | "mistral";
export type CompatProvider = Exclude<Provider, "mistral">;

const COMPAT: Record<CompatProvider, { url: string; keyVar: string; modelVar: string; model: string }> = {
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keyVar: "GEMINI_API_KEY",
    modelVar: "GEMINI_MODEL",
    model: "gemini-3.5-flash",
  },
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    keyVar: "GROQ_API_KEY",
    modelVar: "GROQ_MODEL",
    model: "openai/gpt-oss-120b",
  },
};

const KEY_VAR: Record<Provider, string> = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", mistral: "MISTRAL_API_KEY" };
const DEFAULT_ORDER: Provider[] = ["gemini", "groq", "mistral"];

function keyOf(p: Provider): string {
  const key = process.env[KEY_VAR[p]]?.trim() ?? "";
  // Copied-over example values ("your-mistral-api-key-here") don't count.
  return key.length >= 20 && !/^your[-_]|placeholder|changeme|example/i.test(key) ? key : "";
}

export function hasKey(p: Provider): boolean {
  return keyOf(p) !== "";
}

/** The providers to try, in order: LLM_PROVIDERS, or every provider with a key (Gemini, Groq, Mistral). */
export function providerChain(): Provider[] {
  const named = (process.env.LLM_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider => (DEFAULT_ORDER as string[]).includes(s));
  const order = named.length ? [...new Set(named)] : DEFAULT_ORDER;
  return order.filter(hasKey);
}

// ---------------------------------------------------------------------------
// Resting: a provider that refused or failed is skipped for a while.

const restingUntil = new Map<Provider, number>();

export function isResting(p: Provider): boolean {
  return (restingUntil.get(p) ?? 0) > Date.now();
}

export function rest(p: Provider, ms: number): void {
  restingUntil.set(p, Math.max(restingUntil.get(p) ?? 0, Date.now() + ms));
}

/** How long to skip a provider after this error: long for billing/key problems, short for limits and outages. */
export function restFor(e: unknown): number {
  const status = (e as { statusCode?: number })?.statusCode;
  const msg = e instanceof Error ? e.message : String(e);
  const code = status ?? Number(msg.match(/Status (\d{3})\b/)?.[1] ?? 0);
  if (code === 401 || code === 402 || code === 403) return 10 * 60_000;
  if (code === 429) return 60_000;
  if (code >= 500 || code === 0) return 60_000; // outage, timeout or network
  return 0; // e.g. 400: the request, not the provider
}

/** Test hook. */
export function resetProviderState(): void {
  restingUntil.clear();
  lastStart.clear();
}

// ---------------------------------------------------------------------------
// OpenAI-style call

const lastStart = new Map<Provider, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Spaces requests to one provider (free tiers allow only a few per minute). */
async function spaced(p: Provider): Promise<void> {
  const v = Number(process.env.LLM_MIN_INTERVAL_MS);
  const min = Number.isFinite(v) && v >= 0 ? v : 1000;
  const now = Date.now();
  const start = Math.max(now, (lastStart.get(p) ?? 0) + min);
  lastStart.set(p, start);
  if (start > now) await sleep(start - now);
}

export type CompatRequest = {
  messages: { role: string; content: unknown }[];
  temperature?: number | null;
  maxTokens?: number | null;
  responseFormat?: { type?: string } | null;
};

export type CompatResponse = {
  choices: { index: number; message: { role: "assistant"; content: string }; finishReason: string | null }[];
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
};

/** Errors read like the Mistral SDK's ("… Status 429 …"), so the same checks apply. */
class ProviderError extends Error {
  constructor(
    p: Provider,
    readonly statusCode: number,
    detail: string,
  ) {
    super(`${p}: API error occurred: Status ${statusCode}. ${detail}`.trim());
  }
}

// Reasoning models (gpt-oss, Gemini) spend tokens thinking before they answer;
// this headroom keeps a short answer from being cut off by its own reasoning.
const REASONING_ALLOWANCE = 1024;

export async function compatComplete(
  p: CompatProvider,
  req: CompatRequest,
  timeoutMs = 30_000,
): Promise<{ res: CompatResponse; model: string }> {
  const cfg = COMPAT[p];
  const model = process.env[cfg.modelVar]?.trim() || cfg.model;
  const base: Record<string, unknown> = {
    model,
    messages: req.messages.map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : JSON.stringify(m.content) })),
    ...(req.temperature != null ? { temperature: req.temperature } : {}),
    max_tokens: (req.maxTokens ?? 900) + REASONING_ALLOWANCE,
  };
  const extra: Record<string, unknown> = {
    reasoning_effort: "low",
    ...(req.responseFormat?.type === "json_object" ? { response_format: { type: "json_object" } } : {}),
  };

  const post = async (body: Record<string, unknown>) => {
    await spaced(p);
    try {
      return await fetch(cfg.url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${keyOf(p)}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new ProviderError(p, 0, e instanceof Error ? e.message : String(e));
    }
  };

  let r = await post({ ...base, ...extra });
  // Some models don't take JSON mode or reasoning_effort: ask plainly (the JSON is parsed anyway).
  if (r.status === 400) r = await post(base);
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new ProviderError(p, r.status, text.slice(0, 300));
  }
  const data = (await r.json().catch(() => null)) as {
    choices?: { message?: { content?: unknown }; finish_reason?: string | null }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  } | null;
  const choice = data?.choices?.[0];
  const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
  if (!content.trim()) throw new ProviderError(p, 502, `empty answer (finish reason: ${choice?.finish_reason ?? "none"})`);
  return {
    model: `${p}:${model}`,
    res: {
      choices: [{ index: 0, message: { role: "assistant", content }, finishReason: choice?.finish_reason ?? null }],
      usage: {
        promptTokens: data?.usage?.prompt_tokens ?? 0,
        completionTokens: data?.usage?.completion_tokens ?? 0,
        totalTokens: data?.usage?.total_tokens ?? 0,
      },
    },
  };
}
