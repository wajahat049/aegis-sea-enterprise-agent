const ELEVENLABS_API = "https://api.elevenlabs.io";

/** Short-lived (15 min to start) WebSocket URL for a private agent; the API key never reaches the browser. */
export async function getElevenLabsSignedUrl(
  apiKey: string,
  agentId: string,
): Promise<string> {
  const url = new URL("/v1/convai/conversation/get-signed-url", ELEVENLABS_API);
  url.searchParams.set("agent_id", agentId);
  const res = await fetch(url, {
    headers: { "xi-api-key": apiKey },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`elevenlabs signed url ${res.status}`);
  }
  const body = (await res.json()) as { signed_url?: unknown };
  if (typeof body.signed_url !== "string") {
    throw new Error("elevenlabs signed url missing");
  }
  return body.signed_url;
}
