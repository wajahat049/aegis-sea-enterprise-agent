import { getConfig } from "../config.js";
import type { RetrievalHit } from "../retrieval/types.js";
import { bedrockAnswer } from "./bedrockAnswer.js";
import { fakeAnswer } from "./fakeAnswer.js";
import { hostedAnswer } from "./hostedAnswer.js";
import type { AnswerOptions, AnswerResult } from "./types.js";

export async function generateAnswer(
  query: string,
  hits: RetrievalHit[],
  options: AnswerOptions = {},
): Promise<AnswerResult> {
  const provider = getConfig().ANSWER_PROVIDER;
  if (provider === "bedrock") {
    return bedrockAnswer(query, hits, options);
  }
  if (provider === "gemini" || provider === "groq" || provider === "openai") {
    return hostedAnswer(provider, query, hits, options);
  }
  return fakeAnswer(query, hits, options);
}
