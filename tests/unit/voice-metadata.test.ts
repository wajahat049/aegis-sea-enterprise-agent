import { describe, expect, it } from "vitest";
import {
  lastUserTranscript,
  priorConversationTurns,
  rolesFromParticipantMetadata,
  toSpokenAnswer,
} from "../../src/voice/agent.js";

describe("rolesFromParticipantMetadata", () => {
  it("reads roles from minted metadata JSON", () => {
    const roles = rolesFromParticipantMetadata(
      JSON.stringify({ roles: ["hr_admin"], sub: "u1" }),
    );
    expect(roles).toEqual(["hr_admin"]);
  });

  it("rejects missing metadata", () => {
    expect(() => rolesFromParticipantMetadata(undefined)).toThrow(
      /missing_participant_metadata/,
    );
  });
});

describe("lastUserTranscript", () => {
  it("returns the newest user message text", () => {
    const text = lastUserTranscript([
      { type: "message", role: "assistant", textContent: "Hi" },
      { type: "message", role: "user", textContent: " first " },
      { type: "function_call" },
      { type: "message", role: "user", textContent: " leave days? " },
    ]);
    expect(text).toBe("leave days?");
  });

  it("returns empty when no user message", () => {
    expect(
      lastUserTranscript([{ type: "message", role: "assistant", textContent: "Hi" }]),
    ).toBe("");
  });
});

describe("priorConversationTurns", () => {
  it("returns prior turns without the current user message", () => {
    const turns = priorConversationTurns([
      { type: "message", role: "assistant", textContent: "Hi" },
      {
        type: "message",
        role: "user",
        textContent: "salary bands?",
      },
      {
        type: "message",
        role: "assistant",
        textContent: "I cannot find authorized policy text.",
      },
      {
        type: "message",
        role: "user",
        textContent: "What do you mean?",
      },
    ]);
    expect(turns).toEqual([
      { role: "assistant", content: "Hi" },
      { role: "user", content: "salary bands?" },
      {
        role: "assistant",
        content: "I cannot find authorized policy text.",
      },
    ]);
  });

  it("drops filler user turns such as a misheard Okay", () => {
    const turns = priorConversationTurns([
      { type: "message", role: "user", textContent: "salary bands?" },
      { type: "message", role: "assistant", textContent: "IC1: MYR 48,000" },
      { type: "message", role: "user", textContent: "Okay." },
      { type: "message", role: "user", textContent: "And for M1?" },
    ]);
    expect(turns).toEqual([
      { role: "user", content: "salary bands?" },
      { role: "assistant", content: "IC1: MYR 48,000" },
    ]);
  });
});

describe("toSpokenAnswer", () => {
  it("strips markdown headings so TTS will not say hash", () => {
    const spoken = toSpokenAnswer(
      "Based on “Leave”: # Annual Leave Policy ## Eligibility Staff get 14 days.",
    );
    expect(spoken).not.toMatch(/#/);
    expect(spoken).toContain("Annual Leave Policy");
    expect(spoken).toContain("14 days");
  });
});

