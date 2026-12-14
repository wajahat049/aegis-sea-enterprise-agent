export type ConversationTurn = {
  role: "user" | "assistant";
  content: string;
};

const FOLLOW_UP =
  /^(what do you mean\b|why( not| can't| can'?t)?\b|can you (explain|clarify)\b|explain( that| this| again)?\b|tell me more\b|how so\b|huh\??$|really\??$|and\??$|so\??$|what\??$|why\??$)/i;

const ACKNOWLEDGEMENT =
  /^(?:(?:ok(?:ay)?|yeah|yep|yes|no|mm+|hmm+|uh+|um+|ah+|oh|right|sure|alright|cool|great|got it|i see|thanks|thank you)[\s,.!?]*)+$/i;

/**
 * Filler / backchannel turns ("Okay.", "Mm, thanks") that are not questions.
 * Speech-to-text also emits these for coughs and speaker echo.
 */
export function isAcknowledgement(query: string): boolean {
  return ACKNOWLEDGEMENT.test(query.trim());
}

/** Short clarifications / reactions that should not replace the prior topic for search. */
export function isFollowUpQuery(query: string): boolean {
  const q = query.trim();
  if (!q || isAcknowledgement(q)) return false;
  if (FOLLOW_UP.test(q)) return true;
  // Very short turns are usually follow-ups ("and then?", "for managers?").
  return (
    q.split(/\s+/).length <= 3 &&
    !/\b(policy|leave|salary|expense|bonus|claim|band|days)\b/i.test(q)
  );
}

/** Last user turn that looks like a real policy question (not a meta follow-up). */
export function lastPolicyUserQuery(
  history: readonly ConversationTurn[],
): string | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i]!;
    if (turn.role !== "user") continue;
    const text = turn.content.trim();
    if (text && !isFollowUpQuery(text)) return text;
  }
  return null;
}

/**
 * Prefer the prior policy question for retrieval when the latest turn is a
 * clarification, so "tell me more" still finds the same docs.
 */
export function resolveRetrievalQuery(
  query: string,
  history: readonly ConversationTurn[] = [],
): string {
  if (!isFollowUpQuery(query)) return query;
  return lastPolicyUserQuery(history) ?? query;
}

export function formatHistoryBlock(
  history: readonly ConversationTurn[],
  maxTurns = 6,
): string {
  const recent = history.slice(-maxTurns);
  if (!recent.length) return "";
  return recent
    .map((t) => `${t.role === "user" ? "User" : "Assistant"}: ${t.content.trim()}`)
    .join("\n");
}
