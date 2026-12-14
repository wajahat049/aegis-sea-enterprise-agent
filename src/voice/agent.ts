/**
 * English voice turn handler shared by the LiveKit Agents worker.
 *
 * Roles MUST come from LiveKit participant metadata minted by
 * POST /v1/livekit/token — never from client-spoken claims.
 *
 * STT: Deepgram · TTS: Cartesia · Room: LiveKit
 * (wired in src/voice/worker.ts)
 */
import { z } from "zod";
import { ROLES, getConfig, type Role } from "../config.js";
import { isAcknowledgement, type ConversationTurn } from "../chat/history.js";
import { runChatPipeline } from "../chat/pipeline.js";
import { GuardrailBlockedError } from "../guardrails/apply.js";

/** Spoken by both voice stacks (LiveKit worker and ElevenLabs agent first_message). */
export const VOICE_GREETING =
  "Hi, I am AegisSEA. Ask me a company policy question in English.";

const metadataSchema = z.object({
  roles: z.array(z.enum(ROLES)).min(1),
  sub: z.string().min(1),
});

export type ChatItemLike = {
  type: string;
  role?: string;
  textContent?: string;
};

export function rolesFromParticipantMetadata(
  metadata: string | undefined,
): Role[] {
  if (!metadata) {
    throw new Error("missing_participant_metadata");
  }
  const parsed = metadataSchema.parse(JSON.parse(metadata));
  return parsed.roles;
}

/** Latest user utterance from a LiveKit chat context (newest last). */
export function lastUserTranscript(
  items: readonly ChatItemLike[] | undefined,
): string {
  if (!items?.length) return "";
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item?.type === "message" && item.role === "user") {
      return (item.textContent ?? "").trim();
    }
  }
  return "";
}

/**
 * Prior user/assistant turns excluding the current (newest) user message.
 * Caps length so the answer prompt stays small for voice latency.
 */
export function priorConversationTurns(
  items: readonly ChatItemLike[] | undefined,
  maxTurns = 6,
): ConversationTurn[] {
  if (!items?.length) return [];
  const turns: ConversationTurn[] = [];
  for (const item of items) {
    if (item.type !== "message") continue;
    if (item.role !== "user" && item.role !== "assistant") continue;
    const content = (item.textContent ?? "").trim();
    if (!content) continue;
    if (item.role === "user" && isAcknowledgement(content)) continue;
    turns.push({ role: item.role, content });
  }
  // Drop the trailing user turn — that is the current question.
  if (turns.length && turns[turns.length - 1]!.role === "user") {
    turns.pop();
  }
  return turns.slice(-maxTurns);
}

/**
 * Strip markdown so TTS does not speak "#" as "hash", "**" as asterisks, etc.
 * Fake answers often embed corpus headings mid-sentence (`…: # Title ## Section`).
 */
export function toSpokenAnswer(answer: string): string {
  return answer
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(^|[\s:])#{1,6}\s+/g, "$1")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\n{2,}/g, ". ")
    .replace(/\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export async function handleVoiceTurn(
  roles: readonly Role[],
  transcript: string,
  history: readonly ConversationTurn[] = [],
  route: "/v1/voice" | "/v1/elevenlabs" = "/v1/voice",
): Promise<{ answer: string; spoken: string; latencyMs: number }> {
  const text = transcript.trim();
  if (!text) {
    const answer = "I did not catch that. Please ask a policy question.";
    return { answer, spoken: answer, latencyMs: 0 };
  }
  try {
    const result = await runChatPipeline(roles, text, {
      route,
      k: 5,
      history,
    });
    const spoken = toSpokenAnswer(result.answer);
    return { answer: result.answer, spoken, latencyMs: result.latencyMs };
  } catch (err) {
    if (err instanceof GuardrailBlockedError) {
      // Keep spoken text generic; reason is for logs (category from safeguard).
      console.warn("[voice] guardrail_blocked", { reason: err.reason, roles });
      const answer =
        "I cannot help with that request under company safety policy.";
      return { answer, spoken: answer, latencyMs: 0 };
    }
    throw err;
  }
}

export function assertVoiceEnv(): void {
  const cfg = getConfig();
  const missing: string[] = [];
  if (!cfg.LIVEKIT_URL) missing.push("LIVEKIT_URL");
  if (!cfg.LIVEKIT_API_KEY) missing.push("LIVEKIT_API_KEY");
  if (!cfg.LIVEKIT_API_SECRET) missing.push("LIVEKIT_API_SECRET");
  if (!cfg.DEEPGRAM_API_KEY) missing.push("DEEPGRAM_API_KEY");
  if (!cfg.CARTESIA_API_KEY) missing.push("CARTESIA_API_KEY");
  if (missing.length) {
    throw new Error(`Voice env incomplete: ${missing.join(", ")}`);
  }
}
