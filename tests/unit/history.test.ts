import { describe, expect, it } from "vitest";
import {
  isAcknowledgement,
  isFollowUpQuery,
  resolveRetrievalQuery,
} from "../../src/chat/history.js";
import { fakeAnswer } from "../../src/agent/fakeAnswer.js";

describe("isFollowUpQuery", () => {
  it("detects clarification follow-ups", () => {
    expect(isFollowUpQuery("What do you mean you can't find authorized text?")).toBe(
      true,
    );
    expect(isFollowUpQuery("why?")).toBe(true);
    expect(isFollowUpQuery("tell me more")).toBe(true);
  });

  it("does not treat acknowledgements as follow-ups", () => {
    for (const q of ["Okay.", "ok", "Mm, thanks", "yeah", "Thank you!"]) {
      expect(isAcknowledgement(q)).toBe(true);
      expect(isFollowUpQuery(q)).toBe(false);
    }
    expect(isAcknowledgement("Okay, what about M1?")).toBe(false);
    expect(isAcknowledgement("What are the IC3 salary bands?")).toBe(false);
  });

  it("leaves policy questions alone", () => {
    expect(isFollowUpQuery("What are the IC3 salary bands?")).toBe(false);
    expect(isFollowUpQuery("How many annual leave days?")).toBe(false);
  });
});

describe("resolveRetrievalQuery", () => {
  it("reuses the prior policy question for follow-ups", () => {
    expect(
      resolveRetrievalQuery("What do you mean?", [
        { role: "user", content: "employee salary bands" },
        { role: "assistant", content: "Not available for your role." },
      ]),
    ).toBe("employee salary bands");
  });

  it("keeps a fresh policy question", () => {
    expect(
      resolveRetrievalQuery("How many leave days?", [
        { role: "user", content: "salary bands" },
        { role: "assistant", content: "Denied." },
      ]),
    ).toBe("How many leave days?");
  });
});

describe("fakeAnswer with history", () => {
  it("explains a prior refusal instead of repeating a bare no-hits line", async () => {
    const result = await fakeAnswer("What do you mean?", [], {
      roles: ["employee"],
      history: [
        { role: "user", content: "salary bands?" },
        {
          role: "assistant",
          content:
            "I do not have company policy text available for employee on that topic.",
        },
      ],
    });
    expect(result.answer.toLowerCase()).toMatch(/role|employee|earlier/);
    expect(result.answer.toLowerCase()).not.toBe(
      "i cannot find authorized policy text.",
    );
  });
});
