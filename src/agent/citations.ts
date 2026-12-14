import type { RetrievalHit } from "../retrieval/types.js";
import type { AnswerPayload, Citation } from "./types.js";

/** Drop citations whose chunkId is not in the retrieved hit set. */
export function filterValidCitations(
  payload: AnswerPayload,
  hits: RetrievalHit[],
): AnswerPayload {
  const allowed = new Set(hits.map((h) => h.chunkId));
  const citations: Citation[] = payload.citations.filter((c) =>
    allowed.has(c.chunkId),
  );
  return { answer: payload.answer, citations };
}
