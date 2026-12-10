/**
 * Which gateway answers a strategy-writer call. OpenRouter by default; Orbio (orbio.so) only when
 * AI_WRITER_PROVIDER=orbio and ORBIO_API_KEY are both set, as an experiment to compare cost and failures
 * (docs/outreach-orbio.md). The co-pilot, Ask your agent and trench social calls stay on OpenRouter.
 *
 * When Orbio answers 402 (no balance), 429 (rate limited) or 503 (no upstream), the call is tried once
 * on OpenRouter; Orbio's docs say nothing is charged for those. Any other Orbio error is final, like an
 * OpenRouter error today. The returned `served` label goes into ai_generations.note, so each call
 * records which gateway answered.
 */
import { chatJson, OpenRouterError, type ChatProvider, type ChatResult } from "./openrouter.ts";

export const FALLBACK_STATUSES: ReadonlySet<number> = new Set([402, 429, 503]);

export type ProviderSettings = {
  /** AI_WRITER_PROVIDER; anything but "orbio" means OpenRouter. */
  preferred: string | null;
  openRouterKey: string | null;
  orbioKey: string | null;
};

type ChatRequest = Omit<Parameters<typeof chatJson>[0], "apiKey" | "provider">;

/** The gateway to try first, or null when no usable key is set (the writer is then unavailable). */
export function firstProvider(settings: ProviderSettings): ChatProvider | null {
  if (settings.preferred === "orbio" && settings.orbioKey) return "orbio";
  return settings.openRouterKey ? "openrouter" : null;
}

export class ProviderError extends OpenRouterError {
  constructor(
    message: string,
    status: number | null,
    /** Which gateways were tried, for the generation's note. */
    readonly served: string,
  ) {
    super(message, status);
    this.name = "ProviderError";
  }
}

/** One chat call on the preferred gateway, with the single OpenRouter retry described above. */
export async function chatWithFallback(settings: ProviderSettings, request: ChatRequest): Promise<{ answer: ChatResult; served: string }> {
  const first = firstProvider(settings);
  if (!first) throw new ProviderError("No AI provider key is set", null, "none");
  if (first === "openrouter") {
    try {
      return { answer: await chatJson({ ...request, apiKey: settings.openRouterKey!, provider: "openrouter" }), served: "openrouter" };
    } catch (cause) {
      throw asProviderError(cause, "openrouter");
    }
  }

  try {
    return { answer: await chatJson({ ...request, apiKey: settings.orbioKey!, provider: "orbio" }), served: "orbio" };
  } catch (cause) {
    const status = cause instanceof OpenRouterError ? cause.status : null;
    if (status === null || !FALLBACK_STATUSES.has(status) || !settings.openRouterKey) throw asProviderError(cause, `orbio ${status ?? "error"}`);
    const served = `openrouter (fallback: orbio ${status})`;
    try {
      return { answer: await chatJson({ ...request, apiKey: settings.openRouterKey, provider: "openrouter" }), served };
    } catch (retryCause) {
      throw asProviderError(retryCause, served);
    }
  }
}

function asProviderError(cause: unknown, served: string): ProviderError {
  if (cause instanceof OpenRouterError) return new ProviderError(cause.message, cause.status, served);
  return new ProviderError(cause instanceof Error ? cause.message : String(cause), null, served);
}
