import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { createBedrockRuntimeClient } from "../aws/bedrockClient.js";
import { getConfig } from "../config.js";
import type { RetrievalHit } from "../retrieval/types.js";
import { filterValidCitations } from "./citations.js";
import { buildAnswerPrompt, extractJson, noHitsAnswer } from "./prompt.js";
import {
  answerPayloadSchema,
  type AnswerOptions,
  type AnswerResult,
} from "./types.js";

export async function bedrockAnswer(
  query: string,
  hits: RetrievalHit[],
  options: AnswerOptions = {},
): Promise<AnswerResult> {
  const hasHistory = (options.history?.length ?? 0) > 0;
  if (hits.length === 0 && !hasHistory) {
    return {
      answer: noHitsAnswer(options.roles ?? []),
      citations: [],
      usage: { inputTokens: 0, outputTokens: 20 },
    };
  }

  const cfg = getConfig();
  const client = createBedrockRuntimeClient();
  const prompt = buildAnswerPrompt(query, hits, options);

  const res = await client.send(
    new ConverseCommand({
      modelId: cfg.BEDROCK_CHAT_MODEL_ID,
      messages: [
        {
          role: "user",
          content: [{ text: prompt }],
        },
      ],
      // Keep completions short — policy answers + lower Bedrock spend.
      inferenceConfig: { maxTokens: 512, temperature: 0 },
    }),
  );

  const text =
    res.output?.message?.content
      ?.map((c) => ("text" in c ? c.text : ""))
      .join("")
      .trim() ?? "";

  const parsed = answerPayloadSchema.parse(extractJson(text));
  const filtered = filterValidCitations(parsed, hits);

  return {
    ...filtered,
    usage: {
      inputTokens: res.usage?.inputTokens ?? 0,
      outputTokens: res.usage?.outputTokens ?? 0,
    },
  };
}
