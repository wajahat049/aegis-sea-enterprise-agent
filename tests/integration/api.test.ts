import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { signDevToken } from "../../src/api/auth.js";
import { buildServer } from "../../src/api/server.js";
import { closePools } from "../../src/db/pool.js";
import "./setup.js";

describe("API /v1/retrieve", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildServer();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closePools();
  });

  it("returns 401 without token", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/retrieve",
      payload: { query: "annual leave" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("returns 400 when body includes roles", async () => {
    const token = await signDevToken(["employee"]);
    const res = await app.inject({
      method: "POST",
      url: "/v1/retrieve",
      headers: { authorization: `Bearer ${token}` },
      payload: { query: "annual leave", roles: ["hr_admin"] },
    });
    expect(res.statusCode).toBe(400);
  });

  it("returns hits for authorized employee query", async () => {
    const token = await signDevToken(["employee"]);
    const res = await app.inject({
      method: "POST",
      url: "/v1/retrieve",
      headers: { authorization: `Bearer ${token}` },
      payload: { query: "How many annual leave days do new staff get?", k: 3 },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { hits: unknown[] };
    expect(Array.isArray(body.hits)).toBe(true);
    expect(body.hits.length).toBeGreaterThan(0);
  });
});
