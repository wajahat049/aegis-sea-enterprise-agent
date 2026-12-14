import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { ConversationTurn } from "../../chat/history.js";
import {
  lastUserTranscript,
  priorConversationTurns,
  type ChatItemLike,
} from "../agent.js";

/**
 * ElevenLabs Agents "custom LLM" contract: an OpenAI Chat Completions request
 * (always `stream: true`), answered as SSE chunks ending in `data: [DONE]`.
 * Only `aegis_ticket` is read from `elevenlabs_extra_body`; any other field the
 * browser sends there (e.g. a forged `roles`) is ignored.
 */

const contentPartSchema = z
  .object({ type: z.string().optional(), text: z.string().optional() })
  .passthrough();

const messageSchema = z
  .object({
    role: z.string(),
    content: z
      .union([z.string(), z.array(contentPartSchema), z.null()])
      .optional(),
  })
  .passthrough();

export const customLlmRequestSchema = z
  .object({
    model: z.string().optional(),
    messages: z.array(messageSchema).max(200),
    elevenlabs_extra_body: z
      .object({ aegis_ticket: z.string().max(128).optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type CustomLlmRequest = z.infer<typeof customLlmRequestSchema>;

function messageText(content: CustomLlmRequest["messages"][number]["content"]) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join(" ");
  }
  return "";
}

/** Current user utterance plus prior turns; system/tool messages are dropped. */
export function extractVoiceTurn(messages: CustomLlmRequest["messages"]): {
  transcript: string;
  history: ConversationTurn[];
} {
  const items: ChatItemLike[] = messages.map((m) => ({
    type: "message",
    role: m.role,
    textContent: messageText(m.content),
  }));
  return {
    transcript: lastUserTranscript(items),
    history: priorConversationTurns(items),
  };
}

/** Constant-time check of `Authorization: Bearer <secret>`. */
export function isAuthorizedLlmCall(
  authorization: string | undefined,
  secret: string,
): boolean {
  if (!secret || !authorization?.startsWith("Bearer ")) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(
    digest(authorization.slice("Bearer ".length)),
    digest(secret),
  );
}

export type SseChunkWriter = {
  /** Role-only first chunk; sent before the pipeline runs so ElevenLabs sees a fast first byte. */
  open(): string;
  content(text: string): string;
  close(): string;
};

export function sseChunkWriter(model: string): SseChunkWriter {
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const frame = (
    delta: Record<string, string>,
    finishReason: "stop" | null,
  ) =>
    `data: ${JSON.stringify({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index: 0, delta, finish_reason: finishReason }],
    })}\n\n`;
  return {
    open: () => frame({ role: "assistant", content: "" }, null),
    content: (text) => frame({ content: text }, null),
    close: () => `${frame({}, "stop")}data: [DONE]\n\n`,
  };
}
