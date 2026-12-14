import { afterAll, describe, expect, it } from "vitest";
import { CANARIES } from "../../src/config.js";
import { withRoles, closePools } from "../../src/db/pool.js";
import "./setup.js";

describe("RLS proof", () => {
  afterAll(async () => {
    await closePools();
  });

  it("employee raw SELECT sees zero restricted canary rows", async () => {
    const rows = await withRoles(["employee"], async (client) => {
      const res = await client.query<{ content: string }>(
        `SELECT content FROM chunks`,
      );
      return res.rows;
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => !r.content.includes(CANARIES.hr))).toBe(true);
    expect(rows.every((r) => !r.content.includes(CANARIES.finance))).toBe(
      true,
    );
  });

  it("hr_admin can see HR canary via raw SELECT", async () => {
    const rows = await withRoles(["hr_admin"], async (client) => {
      const res = await client.query<{ content: string }>(
        `SELECT content FROM chunks WHERE content LIKE $1`,
        [`%${CANARIES.hr}%`],
      );
      return res.rows;
    });
    expect(rows.length).toBeGreaterThan(0);
  });
});
