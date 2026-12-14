import { describe, expect, it } from "vitest";
import { understandQuery } from "../../src/query/understand.js";

describe("understandQuery", () => {
  it("pass-through returns en and same retrievalQuery", async () => {
    const u = await understandQuery("  Hello leave policy  ");
    expect(u.lang).toBe("en");
    expect(u.retrievalQuery).toBe("Hello leave policy");
    expect(u.originalQuery).toBe("Hello leave policy");
  });
});
