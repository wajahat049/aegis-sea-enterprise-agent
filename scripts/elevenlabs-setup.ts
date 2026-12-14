/**
 * Create or update the ElevenLabs agent that uses this API as its custom LLM.
 *
 *   npm run elevenlabs:setup -- https://<your-tunnel>.ngrok.app
 *
 * Needs ELEVENLABS_API_KEY and ELEVENLABS_LLM_SECRET in .env. Updates the agent in
 * ELEVENLABS_AGENT_ID if set, otherwise creates one and prints its id.
 */
import { getConfig } from "../src/config.js";
import { VOICE_GREETING } from "../src/voice/agent.js";

const API = "https://api.elevenlabs.io";

async function call<T>(
  apiKey: string,
  method: "POST" | "PATCH",
  path: string,
  body: unknown,
): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "xi-api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 500)}`);
  }
  return JSON.parse(text) as T;
}

async function main(): Promise<void> {
  const cfg = getConfig();
  const publicUrl = (process.argv[2] ?? "").replace(/\/+$/, "");
  if (!/^https:\/\//.test(publicUrl)) {
    throw new Error("Pass the public https URL of this API (e.g. ngrok) as the first argument.");
  }
  if (!cfg.ELEVENLABS_API_KEY || !cfg.ELEVENLABS_LLM_SECRET) {
    throw new Error("Set ELEVENLABS_API_KEY and ELEVENLABS_LLM_SECRET (32+ chars) in .env first.");
  }

  const { secret_id } = await call<{ secret_id: string }>(
    cfg.ELEVENLABS_API_KEY,
    "POST",
    "/v1/convai/secrets",
    {
      type: "new",
      name: `aegis-llm-secret-${new Date().toISOString().slice(0, 19)}`,
      value: cfg.ELEVENLABS_LLM_SECRET,
    },
  );

  const agent = {
    name: "AegisSEA policy assistant (custom LLM)",
    conversation_config: {
      agent: {
        first_message: VOICE_GREETING,
        language: "en",
        prompt: {
          // ElevenLabs forwards this as the system message; the API ignores it and
          // answers from the RBAC pipeline using the roles bound to the session ticket.
          prompt: "You are AegisSEA, an enterprise policy assistant.",
          llm: "custom-llm",
          custom_llm: {
            url: `${publicUrl}/v1/elevenlabs/llm`,
            model_id: "aegis-rbac-rag",
            api_key: { secret_id },
            api_type: "chat_completions",
          },
          // A backup LLM would answer without RBAC retrieval: never cascade.
          backup_llm_config: { preference: "disabled" },
          cascade_timeout_seconds: 15,
        },
      },
      tts: {
        // English agents must use an English-only model (turbo_v2 or flash_v2).
        model_id: "eleven_flash_v2",
        ...(cfg.ELEVENLABS_VOICE_ID ? { voice_id: cfg.ELEVENLABS_VOICE_ID } : {}),
      },
    },
    platform_settings: {
      auth: { enable_auth: true },
      overrides: { custom_llm_extra_body: true },
    },
  };

  if (cfg.ELEVENLABS_AGENT_ID) {
    await call(
      cfg.ELEVENLABS_API_KEY,
      "PATCH",
      `/v1/convai/agents/${encodeURIComponent(cfg.ELEVENLABS_AGENT_ID)}`,
      agent,
    );
    console.log(`Updated agent ${cfg.ELEVENLABS_AGENT_ID} → ${publicUrl}/v1/elevenlabs/llm`);
  } else {
    const { agent_id } = await call<{ agent_id: string }>(
      cfg.ELEVENLABS_API_KEY,
      "POST",
      "/v1/convai/agents/create",
      agent,
    );
    console.log(`Created agent. Add to .env:\nELEVENLABS_AGENT_ID=${agent_id}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
