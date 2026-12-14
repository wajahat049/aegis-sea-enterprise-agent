import { getConfig } from "../config.js";
import { chatCompletion, type ChatProvider } from "../llm/openaiCompat.js";
import type { RetrievalHit } from "../retrieval/types.js";
import { filterValidCitations } from "./citations.js";
import { buildAnswerPrompt, extractJson, noHitsAnswer } from "./prompt.js";
import {
  answerPayloadSchema,
  type AnswerOptions,
  type AnswerResult,
} from "./types.js";

// Reasoning models (Gemini 3.x, OpenAI GPT-6, some Groq models) spend tokens
// thinking before the JSON body, so keep a generous completion budget.
const MAX_TOKENS: Record<ChatProvider, number> = {
  gemini: 4096,
  groq: 2048,
  openai: 4096,
};

function chatModelFor(provider: ChatProvider): string {
  const cfg = getConfig();
  return {
    gemini: cfg.GEMINI_CHAT_MODEL,
    groq: cfg.GROQ_CHAT_MODEL,
    openai: cfg.OPENAI_CHAT_MODEL,
  }[provider];
}

/** Cited answer from Gemini, Groq or OpenAI via their OpenAI-compatible APIs. */
export async function hostedAnswer(
  provider: ChatProvider,
  query: string,
  hits: RetrievalHit[],
  options: AnswerOptions = {},
): Promise<AnswerResult> {
  const hasHistory = (options.history?.length ?? 0) > 0;
  // Empty retrieval with no prior turns → static role refusal (no LLM spend).
  if (hits.length === 0 && !hasHistory) {
    return {
      answer: noHitsAnswer(options.roles ?? []),
      citations: [],
      usage: { inputTokens: 0, outputTokens: 20 },
    };
  }

  // Do not use Groq response_format=json_object: several models return
  // json_validate_failed with empty failed_generation. extractJson is enough.
  const res = await chatCompletion(provider, {
    model: chatModelFor(provider),
    messages: [
      { role: "user", content: buildAnswerPrompt(query, hits, options) },
    ],
    maxTokens: MAX_TOKENS[provider],
    temperature: 0,
    jsonMode: false,
  });

  if (!res.text.trim()) {
    throw new Error(`${provider} returned an empty answer`);
  }

  const parsed = answerPayloadSchema.parse(extractJson(res.text));
  return { ...filterValidCitations(parsed, hits), usage: res.usage };
}
