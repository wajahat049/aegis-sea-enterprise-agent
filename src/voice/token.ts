import { AccessToken } from "livekit-server-sdk";
import type { AuthUser } from "../api/auth.js";
import { getConfig } from "../config.js";

export async function mintLiveKitToken(user: AuthUser): Promise<{
  token: string;
  url: string;
  roomName: string;
}> {
  const cfg = getConfig();
  if (!cfg.LIVEKIT_API_KEY || !cfg.LIVEKIT_API_SECRET || !cfg.LIVEKIT_URL) {
    throw new Error(
      "LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET are required",
    );
  }

  const roomName = `aegis-${user.sub}`.replace(/[^a-zA-Z0-9_-]/g, "-");
  const at = new AccessToken(cfg.LIVEKIT_API_KEY, cfg.LIVEKIT_API_SECRET, {
    identity: user.sub,
    metadata: JSON.stringify({ roles: user.roles, sub: user.sub }),
    ttl: "1h",
  });
  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
  });

  const token = await at.toJwt();
  return { token, url: cfg.LIVEKIT_URL, roomName };
}
