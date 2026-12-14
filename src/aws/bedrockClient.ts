import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { getConfig } from "../config.js";

/** Bedrock client using region + optional explicit keys from `.env`. */
export function createBedrockRuntimeClient(): BedrockRuntimeClient {
  const cfg = getConfig();
  const accessKeyId = cfg.AWS_ACCESS_KEY_ID;
  const secretAccessKey = cfg.AWS_SECRET_ACCESS_KEY;

  if (accessKeyId && secretAccessKey) {
    return new BedrockRuntimeClient({
      region: cfg.AWS_REGION,
      credentials: {
        accessKeyId,
        secretAccessKey,
        ...(cfg.AWS_SESSION_TOKEN
          ? { sessionToken: cfg.AWS_SESSION_TOKEN }
          : {}),
      },
    });
  }

  // Fall back to the default AWS SDK chain (~/.aws, instance role, etc.).
  return new BedrockRuntimeClient({ region: cfg.AWS_REGION });
}
