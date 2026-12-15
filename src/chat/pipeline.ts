import { generateAnswer } from "../agent/answer.js";
import type { AnswerResult } from "../agent/types.js";
import { getConfig, type Role } from "../config.js";
import {
  assertGuardrailAllows,
  GuardrailBlockedError,
} from "../guardrails/apply.js";
import { guardModel } from "../guardrails/safeguard.js";
import { logCostEvent } from "../metering/log.js";
import { understandQuery } from "../query/understand.js";
import { hybridSearch } from "../retrieval/hybridSearch.js";
import type { RetrievalHit } from "../retrieval/types.js";
import {
  resolveRetrievalQuery,
  type ConversationTurn,
} from "./history.js";
import type { PipelineStep, PipelineTrace } from "./trace.js";

export type ChatPipelineResult = {
  query: string;
  roles: Role[];
  answer: string;
  citations: AnswerResult["citations"];
  hits: RetrievalHit[];
  usage: AnswerResult["usage"];
  latencyMs: number;
  guardrailUnits: number;
  trace: PipelineTrace;
};

const ANSWER_PROVIDER_LABELS = {
  fake: "Fake answerer",
  bedrock: "Bedrock",
  gemini: "Gemini",
  groq: "Groq",
  openai: "OpenAI",
} as const;

function guardrailSummary(
  mode: string,
  source: "INPUT" | "OUTPUT",
  redacted: string[],
): string {
  const masked = redacted.length ? `; anonymized ${redacted.join(", ")}` : "";
  if (mode === "noop") return "Passed (GUARDRAILS_MODE=noop, no model call)";
  if (mode === "safeguard") {
    if (source === "OUTPUT" && !getConfig().GUARD_CHECK_OUTPUT) {
      return `Local PII check only (GUARD_CHECK_OUTPUT=false)${masked}`;
    }
    const { provider, model } = guardModel();
    return `Passed ${model} (${provider}) policy check on ${source}${masked}`;
  }
  return `Passed Bedrock ApplyGuardrail on ${source}${masked}`;
}

function hitPreview(h: RetrievalHit) {
  return {
    chunkId: h.chunkId,
    title: h.title,
    allowedRoles: h.allowedRoles,
    score: Number(h.score.toFixed(4)),
    denseRank: h.denseRank,
    keywordRank: h.keywordRank,
    snippet: h.content.replace(/\s+/g, " ").trim().slice(0, 140),
  };
}

export async function runChatPipeline(
  roles: readonly Role[],
  query: string,
  options: {
    k?: number;
    route?: string;
    department?: string;
    history?: readonly ConversationTurn[];
  } = {},
): Promise<ChatPipelineResult> {
  const started = Date.now();
  let guardrailUnits = 0;
  const cfg = getConfig();
  const steps: PipelineStep[] = [];
  const history = options.history ?? [];

  steps.push({
    id: "auth",
    title: "1. Identity from JWT",
    status: "info",
    summary: `Roles used for this request: ${roles.join(", ")}`,
    detail:
      "Roles come only from the verified JWT. The chat body cannot inject roles. Postgres will later SET LOCAL app.roles to this list.",
    data: { roles: [...roles], source: "Authorization Bearer JWT" },
  });

  try {
    const guardedIn = await assertGuardrailAllows(query, "INPUT");
    guardrailUnits += guardedIn.units;
    steps.push({
      id: "guard_in",
      title: "2. Input guardrail",
      status: "ok",
      summary: guardrailSummary(cfg.GUARDRAILS_MODE, "INPUT", guardedIn.redacted),
      detail:
        "Checks prompt-injection / denied topics / PII policies before retrieval. Blocking here never loads restricted chunks into context.",
      data: {
        mode: cfg.GUARDRAILS_MODE,
        source: "INPUT",
        anonymized: guardedIn.redacted,
      },
    });

    const understood = await understandQuery(guardedIn.text);
    const retrievalQuery = resolveRetrievalQuery(
      understood.retrievalQuery,
      history,
    );
    steps.push({
      id: "understand",
      title: "3. Query understanding",
      status: "info",
      summary:
        retrievalQuery === understood.retrievalQuery
          ? `lang=${understood.lang}; retrieval query pass-through`
          : `lang=${understood.lang}; follow-up → retrieve prior topic`,
      detail:
        "Follow-ups reuse the last policy question for search. Phase 6 can also rewrite Bahasa Melayu questions to English.",
      data: {
        lang: understood.lang,
        originalQuery: understood.originalQuery,
        retrievalQuery,
        historyTurns: history.length,
      },
    });

    const hits = await hybridSearch(retrievalQuery, roles, {
      k: options.k ?? 5,
    });

    const restrictedVisible = hits.filter(
      (h) => !h.allowedRoles.includes("employee"),
    );
    steps.push({
      id: "retrieve",
      title: "4. Hybrid retrieval + RLS",
      status: "ok",
      summary: `Returned ${hits.length} chunk(s) after role filter (RRF of dense + keyword)`,
      detail:
        "Search runs inside withRoles(): SQL WHERE allowed_roles && $roles plus forced Postgres RLS. Restricted docs never enter the candidate set for unauthorized roles.",
      data: {
        k: options.k ?? 5,
        hitCount: hits.length,
        restrictedAmongHits: restrictedVisible.length,
        hits: hits.map(hitPreview),
        mechanism: [
          "pgvector cosine (dense)",
          "Postgres FTS ts_rank (keyword, config=simple)",
          "Reciprocal Rank Fusion k=60",
          "RLS policy on aegis_app",
        ],
      },
    });

    const answered = await generateAnswer(understood.originalQuery, hits, {
      history,
      roles,
    });
    const citedIds = new Set(answered.citations.map((c) => c.chunkId));
    const hitIds = new Set(hits.map((h) => h.chunkId));
    const invalidCitations = [...citedIds].filter((id) => !hitIds.has(id));

    steps.push({
      id: "answer",
      title: "5. Answer + citation verify",
      status: invalidCitations.length ? "blocked" : "ok",
      summary:
        cfg.ANSWER_PROVIDER === "fake"
          ? `Fake answerer cited ${answered.citations.length} chunk(s) from retrieved hits`
          : `${ANSWER_PROVIDER_LABELS[cfg.ANSWER_PROVIDER]} answer cited ${answered.citations.length} chunk(s); unknown chunkIds dropped`,
      detail:
        "The model may only cite chunkIds present in retrieved hits. Invented citations are stripped before the response leaves the API.",
      data: {
        answerProvider: cfg.ANSWER_PROVIDER,
        citationCount: answered.citations.length,
        invalidCitationsDropped: invalidCitations.length,
        citations: answered.citations,
        usage: answered.usage,
      },
    });

    const guardedOut = await assertGuardrailAllows(answered.answer, "OUTPUT", {
      allowedSources: hits.map((h) => h.content),
    });
    guardrailUnits += guardedOut.units;
    steps.push({
      id: "guard_out",
      title: "6. Output guardrail",
      status: "ok",
      summary: guardrailSummary(
        cfg.GUARDRAILS_MODE,
        "OUTPUT",
        guardedOut.redacted,
      ),
      detail:
        "Scans the assistant text for PII / policy violations before the client sees it.",
      data: {
        mode: cfg.GUARDRAILS_MODE,
        source: "OUTPUT",
        anonymized: guardedOut.redacted,
      },
    });

    const latencyMs = Date.now() - started;
    const route = options.route ?? "/v1/chat";

    let metered = false;
    try {
      await logCostEvent({
        route,
        roles,
        department: options.department ?? null,
        inputTokens: answered.usage.inputTokens,
        outputTokens: answered.usage.outputTokens,
        guardrailUnits,
        latencyMs,
      });
      metered = true;
    } catch {
      metered = false;
    }

    steps.push({
      id: "meter",
      title: "7. Cost metering",
      status: metered ? "ok" : "info",
      summary: metered
        ? `Logged to cost_events (${latencyMs} ms wall time)`
        : `Metering skipped (${latencyMs} ms wall time)`,
      detail:
        "Stores tokens, guardrail units, latency, and an estimated USD figure for FinOps demos.",
      data: {
        route,
        latencyMs,
        guardrailUnits,
        inputTokens: answered.usage.inputTokens,
        outputTokens: answered.usage.outputTokens,
        metered,
      },
    });

    const trace: PipelineTrace = {
      question: understood.originalQuery,
      roles: [...roles],
      answerProvider: cfg.ANSWER_PROVIDER,
      embedder: cfg.EMBEDDER,
      guardrailsMode: cfg.GUARDRAILS_MODE,
      latencyMs,
      steps,
    };

    return {
      query: understood.originalQuery,
      roles: [...roles],
      answer: guardedOut.text,
      citations: answered.citations,
      hits,
      usage: answered.usage,
      latencyMs,
      guardrailUnits,
      trace,
    };
  } catch (err) {
    if (err instanceof GuardrailBlockedError) {
      steps.push({
        id: "guard_blocked",
        title: "Guardrail blocked",
        status: "blocked",
        summary: err.reason,
        detail:
          "Pipeline stopped. No further retrieval/answer was produced for this turn.",
        data: { reason: err.reason },
      });
    }
    throw err;
  }
}
