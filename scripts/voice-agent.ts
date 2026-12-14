import { cli, WorkerOptions } from "@livekit/agents";
import { fileURLToPath } from "node:url";
import { getConfig } from "../src/config.js";
import {
  assertVoiceEnv,
  handleVoiceTurn,
  rolesFromParticipantMetadata,
} from "../src/voice/agent.js";

const CLI_COMMANDS = new Set([
  "start",
  "dev",
  "connect",
  "console",
  "download-files",
]);

/**
 * LiveKit Agents worker entry.
 *
 *   npm run voice-agent              # defaults to `dev`
 *   npm run voice-agent -- start     # production mode
 *   npm run voice-agent -- --smoke   # env check + one RAG pipeline turn
 */
async function smoke(): Promise<void> {
  getConfig();
  assertVoiceEnv();

  const sampleMeta = JSON.stringify({
    roles: ["employee"],
    sub: "voice-demo",
  });
  const roles = rolesFromParticipantMetadata(sampleMeta);
  const result = await handleVoiceTurn(
    roles,
    "How many annual leave days do new staff get?",
  );
  console.log(JSON.stringify({ roles, ...result }, null, 2));
}

async function main(): Promise<void> {
  getConfig();
  assertVoiceEnv();

  if (process.argv.includes("--smoke")) {
    await smoke();
    return;
  }

  // LiveKit's cli.runApp requires a subcommand; default to local `dev`.
  if (!process.argv.some((arg) => CLI_COMMANDS.has(arg))) {
    process.argv.splice(2, 0, "dev");
  }

  const agentPath = fileURLToPath(
    new URL("../src/voice/worker.ts", import.meta.url),
  );
  // Leave agentName unset so LiveKit auto-dispatches this worker into rooms.
  cli.runApp(
    new WorkerOptions({
      agent: agentPath,
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
