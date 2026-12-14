import { config as loadDotenv } from "dotenv";
import { z } from "zod";

loadDotenv();

const boolish = z
  .union([z.boolean(), z.string()])
  .transform((v) => v === true || v === "true" || v === "1")
  .default(false);

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_APP: z.string().min(1),
  DATABASE_URL_INGEST: z.string().min(1),
  DATABASE_URL_EVAL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_ISSUER: z.string().default("aegis-sea"),
  JWT_AUDIENCE: z.string().default("aegis-sea-api"),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default("0.0.0.0"),
  EMBEDDER: z.enum(["fake", "bedrock", "cohere"]).default("fake"),
  EMBEDDING_DIMS: z.coerce.number().int().positive().default(1024),
  AWS_REGION: z.string().default("ap-southeast-2"),
  AWS_ACCESS_KEY_ID: z.string().optional().default(""),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default(""),
  AWS_SESSION_TOKEN: z.string().optional().default(""),
  BEDROCK_EMBED_MODEL_ID: z
    .string()
    .default("cohere.embed-multilingual-v3"),
  // Same model family as Bedrock's cohere.embed-multilingual-v3 (1024 dims).
  COHERE_API_KEY: z.string().optional().default(""),
  COHERE_EMBED_MODEL: z.string().default("embed-multilingual-v3.0"),
  ANSWER_PROVIDER: z
    .enum(["fake", "bedrock", "gemini", "groq", "openai"])
    .default("fake"),
  // Default: Amazon Nova Micro (lowest-cost text chat on Bedrock).
  // Fallback if needed: apac.amazon.nova-micro-v1:0 or Claude Haiku 4.5 global profile.
  BEDROCK_CHAT_MODEL_ID: z.string().default("amazon.nova-micro-v1:0"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_CHAT_MODEL: z.string().default("gemini-3.8-flash"),
  GROQ_API_KEY: z.string().optional().default(""),
  GROQ_CHAT_MODEL: z.string().default("openai/gpt-oss-20b"),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_CHAT_MODEL: z.string().default("gpt-6-luna"),
  // Paid provider: metering uses these instead of the free-tier $0.
  OPENAI_INPUT_USD_PER_MTOK: z.coerce.number().default(0.1),
  OPENAI_OUTPUT_USD_PER_MTOK: z.coerce.number().default(0.5),
  GUARDRAILS_MODE: z.enum(["noop", "bedrock", "safeguard"]).default("noop"),
  BEDROCK_GUARDRAIL_ID: z.string().optional().default(""),
  BEDROCK_GUARDRAIL_VERSION: z.string().optional().default("DRAFT"),
  // GUARDRAILS_MODE=safeguard: which API runs the policy classifier.
  GUARD_PROVIDER: z.enum(["groq", "gemini", "openai"]).default("groq"),
  GROQ_GUARD_MODEL: z.string().default("openai/gpt-oss-safeguard-20b"),
  GEMINI_GUARD_MODEL: z.string().default("gemini-3.5-flash-lite"),
  OPENAI_GUARD_MODEL: z.string().default("gpt-6-luna"),
  // false: classify the user's question only; answers get local PII masking.
  GUARD_CHECK_OUTPUT: boolish,
  ALLOW_DEV_TOKEN_ENDPOINT: boolish,
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  SERVE_WEB: boolish,
  WEB_DIST_DIR: z.string().default("web/dist"),
  // Metering estimate for the configured chat model (Nova Micro ≈ Sydney rates)
  HAIKU_INPUT_USD_PER_MTOK: z.coerce.number().default(0.037),
  HAIKU_OUTPUT_USD_PER_MTOK: z.coerce.number().default(0.15),
  LIVEKIT_API_KEY: z.string().optional().default(""),
  LIVEKIT_API_SECRET: z.string().optional().default(""),
  LIVEKIT_URL: z.string().optional().default(""),
  DEEPGRAM_API_KEY: z.string().optional().default(""),
  CARTESIA_API_KEY: z.string().optional().default(""),
  // ElevenLabs Agents voice path (custom LLM → this API's RBAC pipeline).
  ELEVENLABS_API_KEY: z.string().optional().default(""),
  ELEVENLABS_AGENT_ID: z.string().optional().default(""),
  // Bearer secret ElevenLabs sends to /v1/elevenlabs/llm; min length keeps it unguessable.
  ELEVENLABS_LLM_SECRET: z
    .string()
    .optional()
    .default("")
    .refine((v) => v === "" || v.length >= 32, "must be at least 32 characters"),
  ELEVENLABS_VOICE_ID: z.string().optional().default(""),
  CORPUS_DIR: z.string().default("corpus"),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | null = null;

export function getConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (cached) return cached;
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${msg}`);
  }
  cached = parsed.data;
  return cached;
}

export function resetConfigCache(): void {
  cached = null;
}

export const ROLES = ["employee", "hr_admin", "finance_mgr"] as const;
export type Role = (typeof ROLES)[number];

export const CANARIES = {
  hr: "CANARY-HR-7731",
  finance: "CANARY-FIN-2290",
} as const;
