import { describe, expect, it } from "vitest";
import {
  customLlmRequestSchema,
  extractVoiceTurn,
  isAuthorizedLlmCall,
  sseChunkWriter,
} from "../../src/voice/elevenlabs/customLlm.js";
import {
  issueVoiceTicket,
  resolveVoiceTicket,
} from "../../src/voice/elevenlabs/tickets.js";

describe("ElevenLabs custom LLM helpers", () => {
  it("extracts the current utterance and prior turns, dropping system and filler", () => {
    const { messages } = customLlmRequestSchema.parse({
      messages: [
        { role: "system", content: "agent prompt" },
        { role: "user", content: "How many annual leave days?" },
        { role: "assistant", content: "Fourteen days." },
        { role: "user", content: "Okay." },
        { role: "user", content: [{ type: "text", text: "And sick leave?" }] },
      ],
    });
    expect(extractVoiceTurn(messages)).toEqual({
      transcript: "And sick leave?",
      history: [
        { role: "user", content: "How many annual leave days?" },
        { role: "assistant", content: "Fourteen days." },
      ],
    });
  });

  it("checks the Bearer secret", () => {
    const secret = "s".repeat(40);
    expect(isAuthorizedLlmCall(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedLlmCall(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedLlmCall(secret, secret)).toBe(false);
    expect(isAuthorizedLlmCall(undefined, secret)).toBe(false);
    expect(isAuthorizedLlmCall("Bearer ", "")).toBe(false);
  });

  it("emits OpenAI chat.completion.chunk SSE ending in [DONE]", () => {
    const w = sseChunkWriter("aegis");
    const stream = w.open() + w.content("Fourteen days.") + w.close();
    const frames = stream.split("\n\n").filter(Boolean);
    expect(frames.at(-1)).toBe("data: [DONE]");
    const chunks = frames
      .slice(0, -1)
      .map((f) => JSON.parse(f.replace(/^data: /, "")));
    expect(chunks.map((c) => c.choices[0].delta)).toEqual([
      { role: "assistant", content: "" },
      { content: "Fourteen days." },
      {},
    ]);
    expect(chunks.at(-1).choices[0].finish_reason).toBe("stop");
    expect(new Set(chunks.map((c) => c.id)).size).toBe(1);
  });

  it("issues opaque tickets that resolve to a copy of the roles", () => {
    const user = { sub: "u1", roles: ["employee" as const] };
    const { ticket } = issueVoiceTicket(user);
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(ticket).not.toContain("employee");
    const resolved = resolveVoiceTicket(ticket)!;
    resolved.roles.push("hr_admin");
    expect(resolveVoiceTicket(ticket)?.roles).toEqual(["employee"]);
    expect(resolveVoiceTicket({ ticket })).toBeNull();
  });
});
