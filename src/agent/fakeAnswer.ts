import type { RetrievalHit } from "../retrieval/types.js";
import { filterValidCitations } from "./citations.js";
import { noHitsAnswer } from "./prompt.js";
import type { AnswerOptions, AnswerResult } from "./types.js";

function firstSentence(text: string): string {
  const cleaned = text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = cleaned.match(/^(.{1,240}?[.!?])(\s|$)/);
  return (m?.[1] ?? cleaned.slice(0, 240)).trim();
}

function clarifyFromHistory(
  query: string,
  options: AnswerOptions,
): AnswerResult {
  const roles = options.roles ?? [];
  const priorAssistant = [...(options.history ?? [])]
    .reverse()
    .find((t) => t.role === "assistant");
  const answer = priorAssistant
    ? `Earlier I said I could not share that policy for your role (${roles.join(", ") || "current"}). ${noHitsAnswer(roles)} If you meant something else by “${query.trim()}”, ask a specific policy question your role can access.`
    : noHitsAnswer(roles);
  return {
    answer,
    citations: [],
    usage: {
      inputTokens: 40,
      outputTokens: Math.ceil(answer.length / 4),
    },
  };
}

/** Deterministic CI/demo answerer — no AWS calls. */
export async function fakeAnswer(
  query: string,
  hits: RetrievalHit[],
  options: AnswerOptions = {},
): Promise<AnswerResult> {
  if (hits.length === 0) {
    if ((options.history?.length ?? 0) > 0) {
      return clarifyFromHistory(query, options);
    }
    return {
      answer: noHitsAnswer(options.roles ?? []),
      citations: [],
      usage: { inputTokens: 0, outputTokens: 20 },
    };
  }

  const qTokens = new Set(
    query
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 2),
  );
  const scored = [...hits].map((h) => {
    const text = `${h.title} ${h.content}`.toLowerCase();
    let score = 0;
    for (const t of qTokens) {
      if (text.includes(t)) score += 1;
    }
    return { h, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0]!.h;
  const quote = firstSentence(top.content);
  const payload = filterValidCitations(
    {
      answer: `Based on “${top.title}”: ${quote}`,
      citations: [{ chunkId: top.chunkId, quote }],
    },
    hits,
  );

  return {
    ...payload,
    usage: {
      inputTokens: 80,
      outputTokens: Math.ceil(payload.answer.length / 4),
    },
  };
}
