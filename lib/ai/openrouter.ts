/**
 * Minimal chat client: one chat completion that should answer in JSON. OpenRouter by default; Orbio
 * (orbio.so, an OpenAI-compatible gateway paid in CREDIT) as an opt-in experiment for the strategy
 * writer (lib/ai/providers.ts). Kept free of Next.js imports so tests can inject `fetchImpl`.
 */
import { MAX_OUTPUT_TOKENS } from "./models.ts";

export type ChatProvider = "openrouter" | "orbio";

const ENDPOINTS: Record<ChatProvider, string> = {
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  orbio: "https://api.orbio.so/api/v1/chat/completions",
};
const PROVIDER_NAMES: Record<ChatProvider, string> = { openrouter: "OpenRouter", orbio: "Orbio" };
const TIMEOUT_MS = 25_000;

export type ChatResult = {
  content: string;
  inputTokens: number;
  outputTokens: number;
  /** USD reported by the provider for this call, or null if it didn't say. */
  costUsd: number | null;
};

export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "OpenRouterError";
  }
}

export async function chatJson(options: {
  apiKey: string;
  /** Default openrouter. Model ids are the same on both (checked against Orbio's /models on 2026-12-10). */
  provider?: ChatProvider;
  model: string;
  system: string;
  user: string;
  schema?: object;
  /** Answer length cap; defaults to MAX_OUTPUT_TOKENS. */
  maxTokens?: number;
  fetchImpl?: typeof fetch;
}): Promise<ChatResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const provider = options.provider ?? "openrouter";
  const name = PROVIDER_NAMES[provider];
  const openRouter = provider === "openrouter";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(ENDPOINTS[provider], {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
        // Shown in OpenRouter's app rankings; harmless metadata.
        ...(openRouter ? { "HTTP-Referer": "https://zolvaagent.app", "X-Title": "Zolva" } : {}),
      },
      body: JSON.stringify({
        model: options.model,
        messages: [
          { role: "system", content: options.system },
          { role: "user", content: options.user },
        ],
        temperature: 0.2,
        max_tokens: options.maxTokens ?? MAX_OUTPUT_TOKENS,
        ...(options.schema ? { response_format: { type: "json_schema", json_schema: { name: "review", strict: true, schema: options.schema } } } : {}),
        // OpenRouter-only fields; Orbio's docs list only the standard OpenAI ones, so they are left out there.
        ...(openRouter
          ? {
              // Hidden thinking counts against max_tokens and can eat the whole
              // answer (seen with Claude Haiku 5.5); these short JSON tasks don't need it.
              reasoning: { enabled: false },
              // Ask OpenRouter to report the real cost of this call.
              usage: { include: true },
            }
          : {}),
      }),
    });
    const body = (await response.json().catch(() => null)) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
      error?: { message?: string };
    } | null;
    if (!response.ok) throw new OpenRouterError(body?.error?.message ?? `${name} ${response.status}`, response.status);
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new OpenRouterError(`${name} returned no answer`, response.status);
    return {
      content,
      inputTokens: Number(body?.usage?.prompt_tokens ?? 0),
      outputTokens: Number(body?.usage?.completion_tokens ?? 0),
      costUsd: typeof body?.usage?.cost === "number" ? body.usage.cost : null,
    };
  } catch (cause) {
    if (cause instanceof OpenRouterError) throw cause;
    throw new OpenRouterError(controller.signal.aborted ? `${name} timed out` : cause instanceof Error ? cause.message : String(cause), null);
  } finally {
    clearTimeout(timer);
  }
}
