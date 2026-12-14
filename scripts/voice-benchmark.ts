/**
 * Same 10 spoken questions through both voice stacks:
 *   A) LiveKit + Deepgram nova-3 + Cartesia sonic-3 (our worker)
 *   B) ElevenLabs Agents (their STT/TTS/turn-taking, this API as custom LLM)
 *
 *   npm run voice-benchmark -- [--stacks livekit,elevenlabs] [--gap-ms 3000]
 *
 * Needs: API on API_BASE (default http://localhost:3001) reachable by ElevenLabs,
 * the LiveKit worker running, macOS `say` and ffmpeg. Both stacks call the same
 * runChatPipeline, so run the API and worker with the same provider env.
 *
 * Questions are synthesized with `say` (one clean voice): this favours STT and is
 * not a substitute for real users. Each question gets a fresh session; stacks are
 * interleaved per question so provider latency drift hits both equally.
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  AudioFrame,
  AudioSource,
  AudioStream,
  LocalAudioTrack,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
  dispose,
} from "@livekit/rtc-node";
import { signDevToken } from "../src/api/auth.js";
import { getConfig, type Role } from "../src/config.js";
import { closePools, getAdminPool } from "../src/db/pool.js";
import {
  answerHasKeywords,
  mean,
  percentile,
  rms,
  wordErrorRate,
} from "../src/eval/voiceMetrics.js";
import { decodeAegisChat, AEGIS_CHAT_TOPIC } from "../src/voice/chat-protocol.js";
import { mintLiveKitToken } from "../src/voice/token.js";

const run = promisify(execFile);

const SAMPLE_RATE = 16_000;
const FRAME_MS = 20;
const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1000;
const LOUD_RMS = 300;
const GREETING_TIMEOUT_MS = 20_000;
const ANSWER_TIMEOUT_MS = 30_000;
const QUIET_AFTER_ANSWER_MS = 1_500;
const QUESTION_IDS = [
  "gq-01", "gq-02", "gq-03", "gq-04", "gq-07",
  "gq-08", "gq-09", "gq-13", "gq-10", "gq-11",
];

type Stack = "livekit" | "elevenlabs";
type Golden = { id: string; question: string; role: Role; expectKeywords: string[] };

type TurnResult = {
  stack: Stack;
  id: string;
  role: Role;
  question: string;
  transcript: string;
  wer: number | null;
  answer: string;
  correct: boolean;
  /** End of our speech → first audible agent audio received. */
  firstAudioMs: number | null;
  /** runChatPipeline latency logged to cost_events for this turn. */
  pipelineMs: number | null;
  pipelineCalls: number;
  /** firstAudioMs − pipelineMs: STT, endpointing, TTS and transport. */
  overheadMs: number | null;
  error?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

// ------------------------------------------------------------------ audio

async function synthesize(q: Golden, dir: string): Promise<Int16Array> {
  const aiff = path.join(dir, `${q.id}.aiff`);
  const pcm = path.join(dir, `${q.id}.pcm`);
  await run("say", ["-v", process.env.BENCH_VOICE ?? "Samantha", "-o", aiff, q.question]);
  await run("ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-ar", String(SAMPLE_RATE), "-ac", "1", "-f", "s16le", pcm]);
  const buf = await readFile(pcm);
  return new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
}

/**
 * Sends 20 ms frames on a wall clock, silence when idle, like a live microphone.
 * `speak` resolves with the time the last speech frame went out.
 */
class PacedMic {
  private queue: Int16Array[] = [];
  private stopped = false;
  private onDrained: ((at: number) => void) | null = null;
  private loop: Promise<void>;

  constructor(private send: (frame: Int16Array) => Promise<void> | void) {
    this.loop = this.pump();
  }

  speak(pcm: Int16Array): Promise<number> {
    for (let i = 0; i < pcm.length; i += FRAME_SAMPLES) {
      const frame = new Int16Array(FRAME_SAMPLES);
      frame.set(pcm.subarray(i, i + FRAME_SAMPLES));
      this.queue.push(frame);
    }
    return new Promise((resolve) => (this.onDrained = resolve));
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.loop;
  }

  private async pump(): Promise<void> {
    const silence = new Int16Array(FRAME_SAMPLES);
    const t0 = performance.now();
    for (let i = 0; !this.stopped; i++) {
      const frame = this.queue.shift();
      await this.send(frame ?? silence);
      if (frame && this.queue.length === 0 && this.onDrained) {
        this.onDrained(Date.now() + FRAME_MS);
        this.onDrained = null;
      }
      const wait = t0 + (i + 1) * FRAME_MS - performance.now();
      if (wait > 0) await sleep(wait);
    }
  }
}

/** Tracks agent audio by arrival time and estimated playout end. */
class AgentEar {
  heardAny = false;
  lastLoudAt = 0;
  playoutEndAt = 0;
  private loudTimes: number[] = [];

  push(samples: Int16Array, at = Date.now()): void {
    this.playoutEndAt = Math.max(this.playoutEndAt, at) + (samples.length / SAMPLE_RATE) * 1000;
    if (rms(samples) > LOUD_RMS) {
      this.heardAny = true;
      this.lastLoudAt = at;
      this.loudTimes.push(at);
    }
  }

  firstLoudAfter(t: number): number | null {
    return this.loudTimes.find((x) => x > t) ?? null;
  }

  /** Waits until the agent has spoken and its audio has finished playing. */
  async untilDone(since: number, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const spoke = this.firstLoudAfter(since) !== null;
      const quiet = Date.now() - Math.max(this.lastLoudAt, this.playoutEndAt) > QUIET_AFTER_ANSWER_MS;
      if (spoke && quiet) return;
      await sleep(100);
    }
  }
}

// ---------------------------------------------------------------- stacks

type RawTurn = { transcript: string; answer: string; speechEndAt: number; firstAudioAt: number | null };

async function runLiveKit(q: Golden, pcm: Int16Array): Promise<RawTurn> {
  const { token, url } = await mintLiveKitToken({
    sub: `bench-${q.id}-${Date.now()}`,
    roles: [q.role],
  });
  const room = new Room();
  const ear = new AgentEar();
  let transcript = "";
  let answer = "";
  let micTrackSid = "";
  let asked = false;

  room.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind !== TrackKind.KIND_AUDIO) return;
    void (async () => {
      for await (const frame of new AudioStream(track, SAMPLE_RATE, 1)) ear.push(frame.data);
    })();
  });
  room.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
    if (topic !== AEGIS_CHAT_TOPIC) return;
    const msg = decodeAegisChat(payload);
    if (asked && msg?.role === "assistant") answer = msg.text;
  });
  room.registerTextStreamHandler("lk.transcription", async (reader) => {
    const attrs = reader.info.attributes ?? {};
    const text = (await reader.readAll()).trim();
    if (attrs["lk.transcribed_track_id"] !== micTrackSid) return;
    if (attrs["lk.transcription_final"] === "false" || !text) return;
    transcript = transcript ? `${transcript} ${text}` : text;
  });

  await room.connect(url, token, { autoSubscribe: true, dynacast: false });
  const source = new AudioSource(SAMPLE_RATE, 1);
  const track = LocalAudioTrack.createAudioTrack("bench-mic", source);
  const pub = await room.localParticipant!.publishTrack(
    track,
    new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }),
  );
  micTrackSid = pub.sid ?? "";
  const mic = new PacedMic((frame) =>
    source.captureFrame(new AudioFrame(frame, SAMPLE_RATE, 1, FRAME_SAMPLES)),
  );

  try {
    await ear.untilDone(0, GREETING_TIMEOUT_MS);
    asked = true;
    const speechEndAt = await mic.speak(pcm);
    await ear.untilDone(speechEndAt, ANSWER_TIMEOUT_MS);
    await sleep(500);
    return { transcript, answer, speechEndAt, firstAudioAt: ear.firstLoudAfter(speechEndAt) };
  } finally {
    await mic.stop();
    await room.disconnect();
  }
}

type ElevenLabsEvent = {
  type: string;
  conversation_initiation_metadata_event?: {
    user_input_audio_format?: string;
    agent_output_audio_format?: string;
  };
  audio_event?: { audio_base_64?: string };
  user_transcription_event?: { user_transcript?: string };
  agent_response_event?: { agent_response?: string };
  ping_event?: { event_id?: number };
};

async function runElevenLabs(q: Golden, pcm: Int16Array, apiBase: string): Promise<RawTurn> {
  const cfg = getConfig();
  const jwt = await signDevToken([q.role], `bench-${q.id}`);
  const res = await fetch(`${apiBase}/v1/elevenlabs/session`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${jwt}`,
      origin: cfg.CORS_ORIGIN,
      "content-type": "application/json",
    },
    body: "{}",
  });
  if (!res.ok) throw new Error(`session ${res.status}: ${await res.text()}`);
  const { signedUrl, ticket } = (await res.json()) as { signedUrl: string; ticket: string };

  const ear = new AgentEar();
  let transcript = "";
  let answer = "";
  let asked = false;
  const ws = new WebSocket(signedUrl);
  const ready = new Promise<void>((resolve, reject) => {
    ws.addEventListener("error", () => reject(new Error("elevenlabs websocket error")));
    ws.addEventListener("close", (e) => reject(new Error(`elevenlabs closed ${e.code} ${e.reason}`)));
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data)) as ElevenLabsEvent;
      switch (msg.type) {
        case "conversation_initiation_metadata": {
          const meta = msg.conversation_initiation_metadata_event ?? {};
          const formats = [meta.user_input_audio_format, meta.agent_output_audio_format];
          if (formats.some((f) => f && f !== "pcm_16000")) {
            reject(new Error(`unexpected audio formats ${formats.join("/")}`));
          } else resolve();
          break;
        }
        case "audio": {
          const buf = Buffer.from(msg.audio_event?.audio_base_64 ?? "", "base64");
          ear.push(new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 2)));
          break;
        }
        case "user_transcript":
          transcript = msg.user_transcription_event?.user_transcript ?? transcript;
          break;
        case "agent_response":
          if (asked) answer = msg.agent_response_event?.agent_response ?? answer;
          break;
        case "ping":
          ws.send(JSON.stringify({ type: "pong", event_id: msg.ping_event?.event_id }));
          break;
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", () => reject(new Error("elevenlabs websocket error")), { once: true });
  });
  ws.send(
    JSON.stringify({
      type: "conversation_initiation_client_data",
      custom_llm_extra_body: { aegis_ticket: ticket },
    }),
  );
  await ready;

  const mic = new PacedMic((frame) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ user_audio_chunk: Buffer.from(frame.buffer).toString("base64") }));
    }
  });
  try {
    await ear.untilDone(0, GREETING_TIMEOUT_MS);
    asked = true;
    const speechEndAt = await mic.speak(pcm);
    await ear.untilDone(speechEndAt, ANSWER_TIMEOUT_MS);
    await sleep(500);
    return { transcript, answer, speechEndAt, firstAudioAt: ear.firstLoudAfter(speechEndAt) };
  } finally {
    await mic.stop();
    ws.close();
  }
}

async function pipelineEvents(route: string, from: Date, to: Date) {
  const { rows } = await getAdminPool().query<{ latency_ms: number }>(
    `SELECT latency_ms FROM cost_events
      WHERE route = $1 AND created_at BETWEEN $2 AND $3
      ORDER BY created_at`,
    [route, from, to],
  );
  return rows.map((r) => r.latency_ms);
}

// ------------------------------------------------------------------ main

function summarize(results: TurnResult[], stack: Stack) {
  const rows = results.filter((r) => r.stack === stack);
  const ok = rows.filter((r) => !r.error);
  const nums = (pick: (r: TurnResult) => number | null) =>
    ok.map(pick).filter((v): v is number => v !== null);
  const round = (v: number | null) => (v === null ? null : Math.round(v));
  return {
    stack,
    turns: rows.length,
    errors: rows.length - ok.length,
    correct: ok.filter((r) => r.correct).length,
    meanWer: mean(nums((r) => r.wer)),
    firstAudioMedianMs: round(percentile(nums((r) => r.firstAudioMs), 50)),
    firstAudioP90Ms: round(percentile(nums((r) => r.firstAudioMs), 90)),
    pipelineMedianMs: round(percentile(nums((r) => r.pipelineMs), 50)),
    overheadMedianMs: round(percentile(nums((r) => r.overheadMs), 50)),
  };
}

async function main(): Promise<void> {
  const cfg = getConfig();
  const apiBase = process.env.API_BASE ?? `http://localhost:${cfg.PORT}`;
  const stacks = (arg("stacks") ?? "livekit,elevenlabs").split(",") as Stack[];
  const gapMs = Number(arg("gap-ms") ?? 3000);

  const golden = JSON.parse(
    await readFile(path.join(process.cwd(), "evals", "datasets", "golden_qa.json"), "utf8"),
  ) as Golden[];
  const questions = QUESTION_IDS.map((id) => golden.find((g) => g.id === id)!);

  const audioDir = path.join(os.tmpdir(), "aegis-voice-bench");
  await mkdir(audioDir, { recursive: true });
  const audio = new Map<string, Int16Array>();
  for (const q of questions) audio.set(q.id, await synthesize(q, audioDir));

  const results: TurnResult[] = [];
  for (const q of questions) {
    for (const stack of stacks) {
      const started = new Date();
      let raw: RawTurn | null = null;
      let error: string | undefined;
      try {
        raw =
          stack === "livekit"
            ? await runLiveKit(q, audio.get(q.id)!)
            : await runElevenLabs(q, audio.get(q.id)!, apiBase);
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      await sleep(300);
      const events = await pipelineEvents(
        stack === "livekit" ? "/v1/voice" : "/v1/elevenlabs",
        started,
        new Date(),
      );
      const pipelineMs = events.at(-1) ?? null;
      const firstAudioMs =
        raw?.firstAudioAt != null ? raw.firstAudioAt - raw.speechEndAt : null;
      const result: TurnResult = {
        stack,
        id: q.id,
        role: q.role,
        question: q.question,
        transcript: raw?.transcript ?? "",
        wer: raw?.transcript ? wordErrorRate(q.question, raw.transcript) : null,
        answer: raw?.answer ?? "",
        correct: raw ? answerHasKeywords(raw.answer, q.expectKeywords) : false,
        firstAudioMs,
        pipelineMs,
        pipelineCalls: events.length,
        overheadMs: firstAudioMs !== null && pipelineMs !== null ? firstAudioMs - pipelineMs : null,
        ...(error || !raw?.firstAudioAt ? { error: error ?? "no agent audio after question" } : {}),
      };
      results.push(result);
      console.log(
        `${stack.padEnd(10)} ${q.id} first-audio=${result.firstAudioMs ?? "-"}ms pipeline=${result.pipelineMs ?? "-"}ms ` +
          `wer=${result.wer?.toFixed(2) ?? "-"} correct=${result.correct}${result.error ? ` error=${result.error}` : ""}`,
      );
      await sleep(gapMs);
    }
  }

  const summary = stacks.map((s) => summarize(results, s));
  console.table(summary);
  const outDir = path.join(process.cwd(), "evals", "results");
  await mkdir(outDir, { recursive: true });
  await writeFile(
    path.join(outDir, "voice_benchmark.json"),
    `${JSON.stringify(
      {
        ranAt: new Date().toISOString(),
        answerProvider: cfg.ANSWER_PROVIDER,
        guardrailsMode: cfg.GUARDRAILS_MODE,
        speechSource: `macOS say (${process.env.BENCH_VOICE ?? "Samantha"}), 16 kHz mono`,
        summary,
        results,
      },
      null,
      2,
    )}\n`,
  );
  console.log("Wrote evals/results/voice_benchmark.json");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePools();
    await dispose();
  });
