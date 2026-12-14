import { getConfig, type Role } from "../config.js";
import { getAppPool } from "../db/pool.js";

export type CostEventInput = {
  route: string;
  roles: readonly Role[];
  department?: string | null;
  inputTokens: number;
  outputTokens: number;
  guardrailUnits: number;
  latencyMs: number;
};

export function estimateUsd(inputTokens: number, outputTokens: number): number {
  const cfg = getConfig();
  // Gemini and Groq run on their free tiers; Bedrock and OpenAI are billed.
  if (cfg.ANSWER_PROVIDER === "openai") {
    return (
      (inputTokens / 1_000_000) * cfg.OPENAI_INPUT_USD_PER_MTOK +
      (outputTokens / 1_000_000) * cfg.OPENAI_OUTPUT_USD_PER_MTOK
    );
  }
  if (cfg.ANSWER_PROVIDER !== "bedrock") return 0;
  return (
    (inputTokens / 1_000_000) * cfg.HAIKU_INPUT_USD_PER_MTOK +
    (outputTokens / 1_000_000) * cfg.HAIKU_OUTPUT_USD_PER_MTOK
  );
}

export async function logCostEvent(event: CostEventInput): Promise<void> {
  const estimatedUsd = estimateUsd(event.inputTokens, event.outputTokens);
  const pool = getAppPool();
  await pool.query(
    `INSERT INTO cost_events
      (route, roles, department, input_tokens, output_tokens, guardrail_units, latency_ms, estimated_usd)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      event.route,
      event.roles as string[],
      event.department ?? null,
      event.inputTokens,
      event.outputTokens,
      event.guardrailUnits,
      event.latencyMs,
      estimatedUsd,
    ],
  );
}
