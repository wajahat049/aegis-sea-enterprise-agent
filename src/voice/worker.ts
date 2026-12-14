/**
 * LiveKit Agents worker: Deepgram STT → RBAC chat pipeline → Cartesia TTS.
 *
 * Run via `npm run voice-agent` (see scripts/voice-agent.ts).
 */
import {
  type JobContext,
  type JobProcess,
  defineAgent,
  log,
  voice,
} from "@livekit/agents";
import * as cartesia from "@livekit/agents-plugin-cartesia";
import * as deepgram from "@livekit/agents-plugin-deepgram";
import * as silero from "@livekit/agents-plugin-silero";
import {
  handleVoiceTurn,
  lastUserTranscript,
  priorConversationTurns,
  rolesFromParticipantMetadata,
} from "./agent.js";
import { isAcknowledgement } from "../chat/history.js";
import { AEGIS_CHAT_TOPIC, encodeAegisChat } from "./chat-protocol.js";
import { RagPlaceholderLLM } from "./rag-llm.js";

export type VoiceProcData = {
  vad?: Awaited<ReturnType<typeof silero.VAD.load>>;
};

async function publishAssistantChat(
  ctx: JobContext<VoiceProcData>,
  text: string,
): Promise<void> {
  const lp = ctx.room.localParticipant;
  if (!lp || !text.trim()) return;
  await lp.publishData(encodeAegisChat("assistant", text), {
    reliable: true,
    topic: AEGIS_CHAT_TOPIC,
  });
}

export default defineAgent({
  prewarm: async (proc: JobProcess<VoiceProcData>) => {
    proc.userData.vad = await silero.VAD.load();
  },

  entry: async (ctx: JobContext<VoiceProcData>) => {
    await ctx.connect();
    const participant = await ctx.waitForParticipant();
    const roles = rolesFromParticipantMetadata(participant.metadata);
    const logger = log();

    const agent = voice.Agent.create({
      instructions:
        "You are AegisSEA, an enterprise policy assistant. Keep spoken answers concise.",
      async *llmNode(_agentCtx, chatCtx) {
        const items = chatCtx.items.map((item) =>
          item.type === "message"
            ? {
                type: "message",
                role: item.role,
                textContent: item.textContent,
              }
            : { type: item.type },
        );
        const transcript = lastUserTranscript(items);
        if (isAcknowledgement(transcript)) {
          logger.info(
            { roles, transcriptPreview: transcript },
            "voice llmNode: acknowledgement, not answering",
          );
          return;
        }
        const history = priorConversationTurns(items);
        logger.info(
          {
            roles,
            historyTurns: history.length,
            transcriptPreview: transcript.slice(0, 120),
          },
          "voice llmNode → RAG pipeline",
        );
        try {
          const { spoken, latencyMs } = await handleVoiceTurn(
            roles,
            transcript,
            history,
          );
          logger.info(
            { latencyMs, answerChars: spoken.length },
            "voice RAG done",
          );
          await publishAssistantChat(ctx, spoken);
          yield spoken;
        } catch (err) {
          logger.error({ err }, "voice RAG failed");
          const fallback =
            "Sorry, I hit an error looking that up. Please try again.";
          await publishAssistantChat(ctx, fallback);
          yield fallback;
        }
      },
    });

    const vad = ctx.proc.userData.vad;
    if (!vad) {
      throw new Error("Silero VAD missing — prewarm failed");
    }

    const session = new voice.AgentSession({
      vad,
      // Required so AgentActivity schedules replies; answers come from llmNode.
      llm: new RagPlaceholderLLM(),
      stt: new deepgram.STT({
        model: "nova-3",
        language: "en-US",
      }),
      tts: new cartesia.TTS({
        model: "sonic-3",
        language: "en",
      }),
      // RAG is not cheap/streaming — wait for end of turn before answering.
      // Raise min delay so late STT finals (e.g. "salary bands?") are not split
      // into a second turn after the first partial commit.
      turnHandling: {
        preemptiveGeneration: { enabled: false },
        endpointing: { minDelay: 1200 },
        // A single word (often speaker echo or a cough transcribed as "Okay")
        // must not cut the agent off mid-answer.
        interruption: { minWords: 2, minDuration: 700 },
      },
    });

    await session.start({
      agent,
      room: ctx.room,
    });

    const greeting =
      "Hi, I am AegisSEA. Ask me a company policy question in English.";
    await publishAssistantChat(ctx, greeting);
    session.say(greeting, { allowInterruptions: true });
  },
});
