import type { FastifyReply, FastifyRequest } from "fastify";
import { getConfig } from "../config.js";

/**
 * CSRF check for cookie/session-style unsafe methods.
 * Only use on POST/PUT/PATCH/DELETE — never on GET/HEAD
 * (browsers often omit Origin on same-origin GET).
 */
export async function requireSameOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const origin = request.headers.origin;
  const allowed = getConfig().CORS_ORIGIN;
  if (!origin || origin !== allowed) {
    // Also allow same host as API when UI is served from Fastify
    const host = request.headers.host;
    const referer = request.headers.referer;
    const okReferer =
      typeof referer === "string" &&
      host &&
      (referer.startsWith(`http://${host}`) ||
        referer.startsWith(`https://${host}`));
    if (!okReferer) {
      return reply.status(403).send({ error: "cross_origin_rejected" });
    }
  }
}
