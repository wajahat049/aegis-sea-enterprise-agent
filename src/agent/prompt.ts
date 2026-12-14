import {
  formatHistoryBlock,
  type ConversationTurn,
} from "../chat/history.js";
import type { Role } from "../config.js";
import type { RetrievalHit } from "../retrieval/types.js";

export type AnswerPromptOptions = {
  history?: readonly ConversationTurn[];
  roles?: readonly Role[];
};

export function noHitsAnswer(roles: readonly Role[] = []): string {
  const roleLabel = roles.length ? roles.join(", ") : "your current role";
  return `I do not have company policy text available for ${roleLabel} on that topic. Restricted documents stay hidden unless you connect with an authorized role. Ask about a policy your role can access, such as leave or expenses.`;
}

export function buildAnswerPrompt(
  query: string,
  hits: RetrievalHit[],
  options: AnswerPromptOptions = {},
): string {
  const roles = options.roles?.length
    ? options.roles.join(", ")
    : "unknown";
  const historyBlock = formatHistoryBlock(options.history ?? []);
  const context =
    hits.length === 0
      ? "(no authorized chunks retrieved for this turn)"
      : hits
          .map(
            (h, i) =>
              `[${i + 1}] chunkId=${h.chunkId}\ntitle=${h.title}\n${h.content}`,
          )
          .join("\n\n");

  return `You are AegisSEA, an enterprise policy assistant speaking with a user whose roles are: ${roles}.

Rules:
- Use ONLY the provided context chunks for policy facts (numbers, tables, procedures, canaries).
- Never invent policy content or cite chunkIds that are not in the context.
- Every chunk in Context has already passed access control for this user's roles. If relevant chunks are present, answer from them. Never claim the user lacks access to information that appears in Context, and never guess which roles can see a document.
- Only when Context is empty or unrelated to a policy fact question, say the document is not available for their role and suggest asking about policies they can access (leave, expenses, etc.). Do NOT invent a workaround that reveals restricted facts.
- If the user asks a follow-up such as "what do you mean?" or "why?", use the conversation history to explain the previous answer briefly. An earlier "company safety policy" refusal came from an automated safety filter, not from access control; if Context now answers the question, explain that and give the answer.
- Keep answers concise and suitable for voice (short sentences).

Return STRICT JSON only (no markdown) with shape:
{"answer":"string","citations":[{"chunkId":"uuid","quote":"short quote from that chunk"}]}
Use an empty citations array when you are explaining a refusal or have no chunks.

${historyBlock ? `Recent conversation:\n${historyBlock}\n\n` : ""}Current user message: ${query}

Context:
${context}`;
}

export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("Model did not return JSON");
  }
}

/** @deprecated Prefer noHitsAnswer(roles) */
export const NO_HITS_ANSWER = noHitsAnswer();
