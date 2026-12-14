import { describe, expect, it } from "vitest";
import { filterValidCitations } from "../../src/agent/citations.js";
import type { RetrievalHit } from "../../src/retrieval/types.js";

const hit = (id: string): RetrievalHit => ({
  chunkId: id,
  documentId: "11111111-1111-1111-1111-111111111111",
  title: "t",
  content: "c",
  score: 1,
  denseRank: 1,
  keywordRank: null,
  allowedRoles: ["employee"],
});

describe("filterValidCitations", () => {
  it("drops unknown chunk ids", () => {
    const a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    const out = filterValidCitations(
      {
        answer: "hi",
        citations: [
          { chunkId: a, quote: "x" },
          { chunkId: b, quote: "y" },
        ],
      },
      [hit(a)],
    );
    expect(out.citations).toHaveLength(1);
    expect(out.citations[0]?.chunkId).toBe(a);
  });
});
