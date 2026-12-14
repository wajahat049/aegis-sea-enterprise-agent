import { describe, expect, it } from "vitest";
import { fuseRrfScores, rrfContribution } from "../../src/retrieval/rrf.js";

describe("rrf", () => {
  it("computes 1/(k+rank)", () => {
    expect(rrfContribution(1, 60)).toBeCloseTo(1 / 61);
    expect(rrfContribution(2, 60)).toBeCloseTo(1 / 62);
  });

  it("sums dense and keyword contributions", () => {
    expect(fuseRrfScores(1, 1, 60)).toBeCloseTo(2 / 61);
    expect(fuseRrfScores(1, null, 60)).toBeCloseTo(1 / 61);
  });
});
