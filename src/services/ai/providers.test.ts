import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const complete = vi.fn();
vi.mock("@mistralai/mistralai", () => ({
  Mistral: class {
    chat = { complete };
  },
}));

const KEY = "k".repeat(32);
const ENV = ["GEMINI_API_KEY", "GROQ_API_KEY", "MISTRAL_API_KEY", "LLM_PROVIDERS", "GEMINI_MODEL", "GROQ_MODEL"];

async function load() {
  vi.resetModules();
  return { client: await import("./mistralClient"), providers: await import("./providers") };
}

const ok = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } }), {
    status: 200,
  });
const fail = (status: number) => new Response("nope", { status });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  for (const k of ENV) delete process.env[k];
  process.env.LLM_MIN_INTERVAL_MS = "0";
  process.env.MISTRAL_MIN_INTERVAL_MS = "0";
  process.env.MISTRAL_RETRY_BASE_MS = "0";
  complete.mockReset();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("providerChain", () => {
  it("keeps only providers with a real key, Gemini first", async () => {
    process.env.GROQ_API_KEY = KEY;
    process.env.MISTRAL_API_KEY = KEY;
    process.env.GEMINI_API_KEY = "your-gemini-api-key-here";
    const { providers } = await load();
    expect(providers.providerChain()).toEqual(["groq", "mistral"]);
  });

  it("follows LLM_PROVIDERS and ignores unknown names", async () => {
    process.env.GEMINI_API_KEY = KEY;
    process.env.GROQ_API_KEY = KEY;
    process.env.LLM_PROVIDERS = "groq, openai, gemini, groq";
    const { providers } = await load();
    expect(providers.providerChain()).toEqual(["groq", "gemini"]);
  });
});

describe("restFor", () => {
  it("rests long on billing or key errors and short on limits and outages", async () => {
    const { providers } = await load();
    expect(providers.restFor({ statusCode: 402 })).toBe(600_000);
    expect(providers.restFor(new Error("API error occurred: Status 401"))).toBe(600_000);
    expect(providers.restFor({ statusCode: 429 })).toBe(60_000);
    expect(providers.restFor({ statusCode: 503 })).toBe(60_000);
    expect(providers.restFor({ statusCode: 400 })).toBe(0);
  });
});

describe("chatComplete across providers", () => {
  it("answers from Gemini in Mistral's response shape", async () => {
    process.env.GEMINI_API_KEY = KEY;
    process.env.MISTRAL_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(ok('{"terms":["plums raw"]}'));
    const { client } = await load();
    const res = await client.chatComplete({ messages: [{ role: "user", content: "hi" }], maxTokens: 100, responseFormat: { type: "json_object" } });
    expect(res.choices[0].message.content).toBe('{"terms":["plums raw"]}');
    expect(res.usage).toMatchObject({ promptTokens: 7, completionTokens: 3 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("generativelanguage.googleapis.com");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: "gemini-3.5-flash", response_format: { type: "json_object" }, reasoning_effort: "low" });
    expect(body.max_tokens).toBeGreaterThan(100);
    expect(complete).not.toHaveBeenCalled();
  });

  it("asks again without the extra fields when a provider rejects them", async () => {
    process.env.GROQ_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(fail(400)).mockResolvedValueOnce(ok("fine"));
    const { client } = await load();
    const res = await client.chatComplete({ messages: [{ role: "user", content: "hi" }], responseFormat: { type: "json_object" } });
    expect(res.choices[0].message.content).toBe("fine");
    const retry = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(retry.response_format).toBeUndefined();
    expect(retry.reasoning_effort).toBeUndefined();
  });

  it("falls through to the next provider and skips a refusing one afterwards", async () => {
    process.env.GEMINI_API_KEY = KEY;
    process.env.GROQ_API_KEY = KEY;
    process.env.MISTRAL_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(fail(429)).mockResolvedValueOnce(fail(402)).mockResolvedValue(ok("unused"));
    complete.mockResolvedValue({ choices: [{ message: { content: "from mistral" } }], usage: { promptTokens: 1, completionTokens: 1 } });
    const { client } = await load();
    const first = await client.chatComplete({ messages: [{ role: "user", content: "hi" }] });
    expect(first.choices[0].message.content).toBe("from mistral");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Gemini and Groq are resting now: Mistral answers without asking them.
    await client.chatComplete({ messages: [{ role: "user", content: "again" }] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("rethrows the last error when every provider fails", async () => {
    process.env.GEMINI_API_KEY = KEY;
    process.env.GROQ_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(fail(500)).mockResolvedValueOnce(fail(429));
    const { client } = await load();
    await expect(client.chatComplete({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(/groq.*Status 429/);
  });

  it("treats an empty answer as a failure", async () => {
    process.env.GEMINI_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(ok(""));
    const { client } = await load();
    await expect(client.chatComplete({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(/Status 502/);
  });
});
