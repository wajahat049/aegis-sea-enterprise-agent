import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import path from "node:path";
import { z } from "zod";
import { getConfig, ROLES, type Role } from "../config.js";
import { runChatPipeline } from "../chat/pipeline.js";
import { GuardrailBlockedError } from "../guardrails/apply.js";
import { hybridSearch } from "../retrieval/hybridSearch.js";
import { requireAuth, signDevToken } from "./auth.js";
import { requireSameOrigin } from "./csrf.js";
import { registerElevenLabsRoutes } from "./elevenlabs.js";
import { mintLiveKitToken } from "../voice/token.js";

export const retrieveBodySchema = z
  .object({
    query: z.string().min(1).max(2000),
    k: z.number().int().min(1).max(20).optional(),
  })
  .strict();

const conversationTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
});

export const chatBodySchema = z
  .object({
    query: z.string().min(1).max(2000),
    k: z.number().int().min(1).max(20).optional(),
    /** Prior turns only (exclude the current query). Cap keeps prompts small. */
    history: z.array(conversationTurnSchema).max(12).optional(),
  })
  .strict();

export const devTokenBodySchema = z
  .object({
    role: z.enum(ROLES),
    sub: z.string().min(1).optional(),
  })
  .strict();

export async function buildServer() {
  const cfg = getConfig();
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: cfg.CORS_ORIGIN,
    credentials: true,
  });

  app.get("/health", async () => ({ ok: true }));

  if (cfg.ALLOW_DEV_TOKEN_ENDPOINT) {
    app.post("/v1/dev/token", async (request, reply) => {
      const parsed = devTokenBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "invalid_body",
          details: parsed.error.flatten(),
        });
      }
      const token = await signDevToken(
        [parsed.data.role],
        parsed.data.sub ?? `dev-${parsed.data.role}`,
      );
      return { token, role: parsed.data.role };
    });
  }

  app.post(
    "/v1/retrieve",
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.user) {
        return reply.status(401).send({ error: "unauthorized" });
      }

      const parsed = retrieveBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "invalid_body",
          details: parsed.error.flatten(),
        });
      }

      if (
        request.body &&
        typeof request.body === "object" &&
        "roles" in (request.body as object)
      ) {
        return reply.status(400).send({ error: "roles_not_allowed_in_body" });
      }

      const hits = await hybridSearch(parsed.data.query, request.user.roles, {
        k: parsed.data.k ?? 5,
      });

      return {
        query: parsed.data.query,
        roles: request.user.roles,
        hits,
      };
    },
  );

  app.post(
    "/v1/chat",
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.user) {
        return reply.status(401).send({ error: "unauthorized" });
      }

      const parsed = chatBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: "invalid_body",
          details: parsed.error.flatten(),
        });
      }

      if (
        request.body &&
        typeof request.body === "object" &&
        "roles" in (request.body as object)
      ) {
        return reply.status(400).send({ error: "roles_not_allowed_in_body" });
      }

      try {
        const result = await runChatPipeline(
          request.user.roles,
          parsed.data.query,
          {
            k: parsed.data.k ?? 5,
            route: "/v1/chat",
            history: parsed.data.history,
          },
        );
        return {
          query: result.query,
          roles: result.roles,
          answer: result.answer,
          citations: result.citations,
          hits: result.hits,
          usage: result.usage,
          latencyMs: result.latencyMs,
          trace: result.trace,
        };
      } catch (err) {
        if (err instanceof GuardrailBlockedError) {
          return reply.status(422).send({
            error: "guardrail_blocked",
            reason: err.reason,
          });
        }
        throw err;
      }
    },
  );

  app.post(
    "/v1/livekit/token",
    { preHandler: [requireAuth, requireSameOrigin] },
    async (request, reply) => {
      if (!request.user) {
        return reply.status(401).send({ error: "unauthorized" });
      }
      try {
        const minted = await mintLiveKitToken(request.user);
        return minted;
      } catch (err) {
        const message = err instanceof Error ? err.message : "livekit_error";
        return reply.status(503).send({ error: "livekit_unavailable", message });
      }
    },
  );

  registerElevenLabsRoutes(app);

  if (cfg.SERVE_WEB) {
    const root = path.resolve(process.cwd(), cfg.WEB_DIST_DIR);
    await app.register(fastifyStatic, { root, prefix: "/" });
    app.setNotFoundHandler((req, reply) => {
      if (req.raw.method === "GET" && !req.url.startsWith("/v1")) {
        return reply.sendFile("index.html");
      }
      return reply.status(404).send({ error: "not_found" });
    });
  }

  return app;
}

export async function startServer(): Promise<void> {
  const cfg = getConfig();
  const app = await buildServer();
  await app.listen({ port: cfg.PORT, host: cfg.HOST });
}

export type { Role };
