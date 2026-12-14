import { getConfig } from "../config.js";

export type ChatProvider = "gemini" | "groq" | "openai";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ChatCompletionResult = {
  text: string;
  usage: { inputTokens: number; outputTokens: number };
};

const BASE_URLS: Record<ChatProvider, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  groq: "https://api.groq.com/openai/v1",
  openai: "https://api.openai.com/v1",
};

const KEY_NAMES: Record<ChatProvider, string> = {
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  openai: "OPENAI_API_KEY",
};

function apiKeyFor(provider: ChatProvider): string {
  const cfg = getConfig();
  const key = {
    gemini: cfg.GEMINI_API_KEY,
    groq: cfg.GROQ_API_KEY,
    openai: cfg.OPENAI_API_KEY,
  }[provider];
  if (!key) {
    throw new Error(`${KEY_NAMES[provider]} is required for provider=${provider}`);
  }
  return key;
}

/** Calls an OpenAI-compatible `/chat/completions` endpoint (Gemini, Groq or OpenAI). */
export async function chatCompletion(
  provider: ChatProvider,
  opts: {
    model: string;
    messages: ChatMessage[];
    maxTokens: number;
    temperature?: number;
    jsonMode?: boolean;
    reasoningEffort?: "low" | "medium" | "high";
    timeoutMs?: number;
  },
): Promise<ChatCompletionResult> {
  // OpenAI reasoning models reject `max_tokens` and any non-default temperature.
  const limits =
    provider === "openai"
      ? { max_completion_tokens: opts.maxTokens }
      : { max_tokens: opts.maxTokens, temperature: opts.temperature ?? 0 };

  const res = await fetch(`${BASE_URLS[provider]}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKeyFor(provider)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: opts.model,
      messages: opts.messages,
      ...limits,
      ...(opts.jsonMode ? { response_format: { type: "json_object" } } : {}),
      ...(opts.reasoningEffort
        ? { reasoning_effort: opts.reasoningEffort }
        : {}),
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  });

  if (!res.ok) {
    const body = (await res.text()).slice(0, 500);
    throw new Error(`${provider} chat ${res.status}: ${body}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  return {
    text: json.choices?.[0]?.message?.content?.trim() ?? "",
    usage: {
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0,
    },
  };
}
