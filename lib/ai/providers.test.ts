import { describe, expect, it } from "vitest";

import { chatWithFallback, firstProvider, ProviderError, type ProviderSettings } from "./providers";

type Call = { url: string; auth: string | null; body: Record<string, unknown> };

/** A fake fetch that answers each call with the next status in `statuses` (200 = a good answer). */
function fakeFetch(statuses: number[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(url), auth: headers.get("Authorization"), body: JSON.parse(String(init?.body)) });
    const status = statuses[calls.length - 1] ?? 500;
    const body =
      status === 200
        ? { choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }
        : { error: { message: `upstream ${status}` } };
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const both: ProviderSettings = { preferred: "orbio", openRouterKey: "or-key", orbioKey: "orbio-key" };
const request = (fetchImpl: typeof fetch) => ({ model: "anthropic/claude-haiku-5.5", system: "s", user: "u", fetchImpl });

describe("strategy writer provider", () => {
  it("uses OpenRouter unless Orbio is chosen and has a key", () => {
    expect(firstProvider({ preferred: null, openRouterKey: "k", orbioKey: "o" })).toBe("openrouter");
    expect(firstProvider({ preferred: "orbio", openRouterKey: "k", orbioKey: null })).toBe("openrouter");
    expect(firstProvider(both)).toBe("orbio");
    expect(firstProvider({ preferred: "orbio", openRouterKey: null, orbioKey: "o" })).toBe("orbio");
    expect(firstProvider({ preferred: null, openRouterKey: null, orbioKey: "o" })).toBeNull();
  });

  it("calls Orbio with its key and only standard OpenAI fields", async () => {
    const { calls, fetchImpl } = fakeFetch([200]);
    const { answer, served } = await chatWithFallback(both, request(fetchImpl));
    expect(served).toBe("orbio");
    expect(answer.content).toBe('{"ok":true}');
    expect(answer.costUsd).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.orbio.so/api/v1/chat/completions");
    expect(calls[0].auth).toBe("Bearer orbio-key");
    expect(calls[0].body).not.toHaveProperty("reasoning");
    expect(calls[0].body).not.toHaveProperty("usage");
  });

  it("keeps OpenRouter's request unchanged by default", async () => {
    const { calls, fetchImpl } = fakeFetch([200]);
    const { served } = await chatWithFallback({ ...both, preferred: null }, request(fetchImpl));
    expect(served).toBe("openrouter");
    expect(calls[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(calls[0].auth).toBe("Bearer or-key");
    expect(calls[0].body).toMatchObject({ reasoning: { enabled: false }, usage: { include: true } });
  });

  it.each([402, 429, 503])("retries once on OpenRouter when Orbio answers %i", async (status) => {
    const { calls, fetchImpl } = fakeFetch([status, 200]);
    const { served } = await chatWithFallback(both, request(fetchImpl));
    expect(served).toBe(`openrouter (fallback: orbio ${status})`);
    expect(calls.map((call) => call.url)).toEqual(["https://api.orbio.so/api/v1/chat/completions", "https://openrouter.ai/api/v1/chat/completions"]);
  });

  it("does not retry other Orbio errors, and reports which gateways failed", async () => {
    const { calls, fetchImpl } = fakeFetch([400, 200]);
    const error = await chatWithFallback(both, request(fetchImpl)).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).served).toBe("orbio 400");
    expect((error as ProviderError).status).toBe(400);
    expect(calls).toHaveLength(1);
  });

  it("does not fall back without an OpenRouter key, and a failed retry names both", async () => {
    const noOpenRouter = fakeFetch([402]);
    const alone = await chatWithFallback({ ...both, openRouterKey: null }, request(noOpenRouter.fetchImpl)).catch((cause: unknown) => cause);
    expect((alone as ProviderError).served).toBe("orbio 402");
    expect(noOpenRouter.calls).toHaveLength(1);

    const bothFail = fakeFetch([503, 500]);
    const failed = await chatWithFallback(both, request(bothFail.fetchImpl)).catch((cause: unknown) => cause);
    expect((failed as ProviderError).served).toBe("openrouter (fallback: orbio 503)");
    expect(bothFail.calls).toHaveLength(2);
  });
});
