import type { FastifyReply, FastifyRequest } from "fastify";
import { createSecretKey } from "node:crypto";
import * as jose from "jose";
import { z } from "zod";
import { getConfig, ROLES, type Role } from "../config.js";

export const jwtClaimsSchema = z.object({
  sub: z.string().min(1),
  roles: z.array(z.enum(ROLES)).min(1),
});

export type AuthUser = {
  sub: string;
  roles: Role[];
};

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export async function signDevToken(
  roles: Role[],
  sub = "dev-user",
): Promise<string> {
  const cfg = getConfig();
  const key = createSecretKey(Buffer.from(cfg.JWT_SECRET));
  return new jose.SignJWT({ roles })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuer(cfg.JWT_ISSUER)
    .setAudience(cfg.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(key);
}

export async function verifyBearer(
  authorizationHeader: string | undefined,
): Promise<AuthUser> {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    throw Object.assign(new Error("Missing bearer token"), { statusCode: 401 });
  }
  const token = authorizationHeader.slice("Bearer ".length).trim();
  const cfg = getConfig();
  const key = createSecretKey(Buffer.from(cfg.JWT_SECRET));
  try {
    const { payload } = await jose.jwtVerify(token, key, {
      issuer: cfg.JWT_ISSUER,
      audience: cfg.JWT_AUDIENCE,
      algorithms: ["HS256"],
    });
    const claims = jwtClaimsSchema.parse({
      sub: payload.sub,
      roles: payload.roles,
    });
    return { sub: claims.sub, roles: claims.roles };
  } catch {
    throw Object.assign(new Error("Invalid token"), { statusCode: 401 });
  }
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  try {
    request.user = await verifyBearer(request.headers.authorization);
  } catch (err) {
    const status =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 401;
    return reply.status(status).send({ error: "unauthorized" });
  }
}
