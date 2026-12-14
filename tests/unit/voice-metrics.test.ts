import { describe, expect, it } from "vitest";
import {
  answerHasKeywords,
  normalizeWords,
  percentile,
  rms,
  wordErrorRate,
} from "../../src/eval/voiceMetrics.js";

describe("voice benchmark metrics", () => {
  it("normalizes punctuation, thousands separators and small number words", () => {
    expect(normalizeWords("Who can approve CapEx above 100,000 MYR?")).toEqual([
      "who", "can", "approve", "capex", "above", "100000", "myr",
    ]);
    expect(normalizeWords("Two days, at 10:00.")).toEqual(["2", "days", "at", "10:00"]);
  });

  it("computes word error rate", () => {
    expect(wordErrorRate("How many leave days?", "how many leave days")).toBe(0);
    expect(wordErrorRate("what is the IC3 salary band", "what is the I see three salary band")).toBeCloseTo(3 / 6);
    expect(wordErrorRate("a b c d", "")).toBe(1);
  });

  it("checks keywords and percentiles", () => {
    expect(answerHasKeywords("New staff get 14 days.", ["14"])).toBe(true);
    expect(answerHasKeywords("The cfo approves.", ["CFO"])).toBe(true);
    expect(answerHasKeywords("Ask HR.", ["14"])).toBe(false);
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([], 50)).toBeNull();
    expect(rms(new Int16Array([3, -4, 3, -4]))).toBeCloseTo(Math.sqrt(12.5));
  });
});
