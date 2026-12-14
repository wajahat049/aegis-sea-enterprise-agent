import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { getConfig } from "../config.js";
import { isAcknowledgement } from "../chat/history.js";
import { handleVoiceTurn } from "../voice/agent.js";
import {
  customLlmRequestSchema,
  extractVoiceTurn,
  isAuthorizedLlmCall,
  sseChunkWriter,
} from "../voice/elevenlabs/customLlm.js";
import { getElevenLabsSignedUrl } from "../voice/elevenlabs/signedUrl.js";
import {
  issueVoiceTicket,
  resolveVoiceTicket,
} from "../voice/elevenlabs/tickets.js";
import { requireAuth } from "./auth.js";
import { requireSameOrigin } from "./csrf.js";

const FALLBACK_SPOKEN =
  "Sorry, I could not look that up just now. Please ask again.";

export function registerElevenLabsRoutes(app: FastifyInstance): void {
  app.post(
    "/v1/elevenlabs/session",
    { preHandler: [requireAuth, requireSameOrigin] },
    async (request, reply) => {
      if (!request.user) {
        return reply.status(401).send({ error: "unauthorized" });
      }
      const cfg = getConfig();
      if (
        !cfg.ELEVENLABS_API_KEY ||
        !cfg.ELEVENLABS_AGENT_ID ||
        !cfg.ELEVENLABS_LLM_SECRET
      ) {
        return reply.status(503).send({ error: "elevenlabs_not_configured" });
      }
      let signedUrl: string;
      try {
        signedUrl = await getElevenLabsSignedUrl(
          cfg.ELEVENLABS_API_KEY,
          cfg.ELEVENLABS_AGENT_ID,
        );
      } catch (err) {
        request.log.warn({ err }, "elevenlabs signed url failed");
        return reply.status(502).send({ error: "elevenlabs_unavailable" });
      }
      const { ticket, expiresAt } = issueVoiceTicket(request.user);
      return { signedUrl, ticket, expiresAt, roles: request.user.roles };
    },
  );

  // ElevenLabs → API, server to server: no Origin, so no requireSameOrigin.
  // Authenticated by the shared Bearer secret; roles come only from the ticket.
  const customLlm = (request: FastifyRequest, reply: FastifyReply) =>
    handleCustomLlm(request, reply);
  app.post("/v1/elevenlabs/llm", customLlm);
  app.post("/v1/elevenlabs/llm/chat/completions", customLlm);
}

async function handleCustomLlm(request: FastifyRequest, reply: FastifyReply) {
  const cfg = getConfig();
  if (!isAuthorizedLlmCall(request.headers.authorization, cfg.ELEVENLABS_LLM_SECRET)) {
    return reply.status(401).send({ error: "unauthorized" });
  }
  const parsed = customLlmRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_body" });
  }
  const user = resolveVoiceTicket(parsed.data.elevenlabs_extra_body?.aegis_ticket);
  if (!user) {
    return reply.status(403).send({ error: "invalid_voice_ticket" });
  }

  const { transcript, history } = extractVoiceTurn(parsed.data.messages);
  const writer = sseChunkWriter(parsed.data.model ?? "aegis-rbac-rag");

  reply.hijack();
  reply.raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  reply.raw.write(writer.open());

  let spoken = "";
  if (transcript && !isAcknowledgement(transcript)) {
    try {
      const turn = await handleVoiceTurn(
        user.roles,
        transcript,
        history,
        "/v1/elevenlabs",
      );
      spoken = turn.spoken;
    } catch (err) {
      request.log.error({ err }, "elevenlabs custom llm turn failed");
      spoken = FALLBACK_SPOKEN;
    }
  }
  if (spoken) reply.raw.write(writer.content(spoken));
  reply.raw.end(writer.close());
}
