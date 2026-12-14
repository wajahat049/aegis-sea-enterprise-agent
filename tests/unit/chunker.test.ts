import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "../../src/ingestion/chunker.js";

describe("chunkMarkdown", () => {
  it("splits on headings into multiple chunks for long docs", () => {
    const body = `# A
${"word ".repeat(200)}
# B
${"other ".repeat(200)}
`;
    const chunks = chunkMarkdown(body, { targetChars: 400, overlapChars: 40 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length > 0)).toBe(true);
  });

  it("returns single chunk for short body", () => {
    expect(chunkMarkdown("# Short\n\nHello world.")).toHaveLength(1);
  });
});
