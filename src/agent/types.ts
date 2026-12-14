import { z } from "zod";
import type { ConversationTurn } from "../chat/history.js";
import type { Role } from "../config.js";

export const citationSchema = z.object({
  chunkId: z.string().uuid(),
  quote: z.string().min(1),
});

export const answerPayloadSchema = z.object({
  answer: z.string().min(1),
  citations: z.array(citationSchema),
});

export type Citation = z.infer<typeof citationSchema>;
export type AnswerPayload = z.infer<typeof answerPayloadSchema>;

export type AnswerUsage = {
  inputTokens: number;
  outputTokens: number;
};

export type AnswerResult = AnswerPayload & {
  usage: AnswerUsage;
};

export type AnswerOptions = {
  history?: readonly ConversationTurn[];
  roles?: readonly Role[];
};
