import { ApplyGuardrailCommand } from "@aws-sdk/client-bedrock-runtime";
import { createBedrockRuntimeClient } from "../aws/bedrockClient.js";
import { getConfig } from "../config.js";
import { redactPii } from "./pii.js";
import { classifyWithSafeguard } from "./safeguard.js";

export type GuardrailSource = "INPUT" | "OUTPUT";

/** `text` is the content to use downstream (PII may be anonymized). */
export type GuardrailResult =
  | { ok: true; units: number; text: string; redacted: string[] }
  | { ok: false; reason: string; units: number };

export class GuardrailBlockedError extends Error {
  readonly statusCode = 422;
  readonly code = "guardrail_blocked";

  constructor(public readonly reason: string) {
    super(reason);
    this.name = "GuardrailBlockedError";
  }
}

export type GuardrailOptions = {
  /** OUTPUT only: role-filtered chunks the answer was grounded on. */
  allowedSources?: readonly string[];
};

async function applySafeguard(
  text: string,
  source: GuardrailSource,
  options: GuardrailOptions,
): Promise<GuardrailResult> {
  // Answers only contain chunks the role may already see, so the model check
  // on OUTPUT is optional; it doubles calls against free-tier rate limits.
  const classify = source === "INPUT" || getConfig().GUARD_CHECK_OUTPUT;
  if (classify) {
    const verdict = await classifyWithSafeguard(text, source);
    if (verdict.violation) {
      return { ok: false, reason: verdict.category, units: 1 };
    }
  }
  const pii = redactPii(
    text,
    source === "OUTPUT" ? options.allowedSources : undefined,
  );
  return {
    ok: true,
    units: classify ? 1 : 0,
    text: pii.text,
    redacted: pii.types,
  };
}

async function applyBedrockGuardrail(
  text: string,
  source: GuardrailSource,
): Promise<GuardrailResult> {
  const cfg = getConfig();
  if (!cfg.BEDROCK_GUARDRAIL_ID) {
    throw new Error("BEDROCK_GUARDRAIL_ID required when GUARDRAILS_MODE=bedrock");
  }

  const client = createBedrockRuntimeClient();
  const res = await client.send(
    new ApplyGuardrailCommand({
      guardrailIdentifier: cfg.BEDROCK_GUARDRAIL_ID,
      guardrailVersion: cfg.BEDROCK_GUARDRAIL_VERSION || "DRAFT",
      source,
      content: [{ text: { text } }],
    }),
  );

  const action = res.action ?? "NONE";
  const units = 1;
  if (action === "GUARDRAIL_INTERVENED") {
    const reason =
      res.assessments
        ?.flatMap((a) => a.topicPolicy?.topics ?? [])
        .map((t) => t.name)
        .filter(Boolean)
        .join(", ") ||
      res.assessments
        ?.flatMap((a) => a.contentPolicy?.filters ?? [])
        .map((f) => f.type)
        .filter(Boolean)
        .join(", ") ||
      "content_blocked";
    return { ok: false, reason: String(reason), units };
  }

  return { ok: true, units, text, redacted: [] };
}

export async function applyGuardrail(
  text: string,
  source: GuardrailSource,
  options: GuardrailOptions = {},
): Promise<GuardrailResult> {
  const mode = getConfig().GUARDRAILS_MODE;
  if (mode === "noop") {
    return { ok: true, units: 0, text, redacted: [] };
  }
  if (mode === "safeguard") {
    return applySafeguard(text, source, options);
  }
  return applyBedrockGuardrail(text, source);
}

export async function assertGuardrailAllows(
  text: string,
  source: GuardrailSource,
  options: GuardrailOptions = {},
): Promise<{ units: number; text: string; redacted: string[] }> {
  const result = await applyGuardrail(text, source, options);
  if (!result.ok) {
    throw new GuardrailBlockedError(result.reason);
  }
  return { units: result.units, text: result.text, redacted: result.redacted };
}
