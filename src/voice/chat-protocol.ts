/** Reliable LiveKit data topic for the voice UI side chat. */
export const AEGIS_CHAT_TOPIC = "aegis.chat";

export type AegisChatMessage = {
  type: "aegis.chat";
  role: "assistant" | "user" | "system";
  text: string;
};

export function encodeAegisChat(
  role: AegisChatMessage["role"],
  text: string,
): Uint8Array {
  const payload: AegisChatMessage = {
    type: "aegis.chat",
    role,
    text,
  };
  return new TextEncoder().encode(JSON.stringify(payload));
}

export function decodeAegisChat(data: Uint8Array): AegisChatMessage | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(data)) as unknown;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as AegisChatMessage).type !== "aegis.chat" ||
      typeof (parsed as AegisChatMessage).text !== "string"
    ) {
      return null;
    }
    const role = (parsed as AegisChatMessage).role;
    if (role !== "assistant" && role !== "user" && role !== "system") {
      return null;
    }
    return { type: "aegis.chat", role, text: (parsed as AegisChatMessage).text };
  } catch {
    return null;
  }
}
