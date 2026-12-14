import type { VoiceConversation } from "@elevenlabs/client";
import { Room, RoomEvent, Track, type Participant } from "livekit-client";
import {
  apiBase,
  mintDevToken,
  mountRolePicker,
  renderLibrary,
} from "./shared.js";

const AEGIS_CHAT_TOPIC = "aegis.chat";
const METER_BARS = 32;

type AegisChatMessage = {
  type: "aegis.chat";
  role: "assistant" | "user" | "system";
  text: string;
};

type Engine = "livekit" | "elevenlabs";
type CallState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "error";
type LiveState = Exclude<CallState, "idle" | "error">;

/** What the UI needs from either voice stack. */
type ActiveCall = {
  inputLevel(): number;
  outputLevel(): number;
  state(): LiveState;
  hangUp(): Promise<void>;
};

const STATE_LABELS: Record<CallState, string> = {
  idle: "Not connected",
  connecting: "Connecting",
  listening: "Listening",
  thinking: "Looking it up",
  speaking: "AegisSEA is speaking",
  error: "Call failed",
};

const STATE_SUBS: Record<LiveState, string> = {
  connecting: "Waiting for the agent to join.",
  listening: "Ask a policy question.",
  thinking: "Guardrails, retrieval and answer are running.",
  speaking: "Talk over it with a few words to interrupt.",
};

const SETUP_HINTS: Record<Engine, string> = {
  livekit: "Needs the API, the voice worker, and LIVEKIT, DEEPGRAM and CARTESIA keys.",
  elevenlabs:
    "Needs ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID and ELEVENLABS_LLM_SECRET, and the API reachable by ElevenLabs (ngrok).",
};

const stateEl = document.querySelector<HTMLParagraphElement>("#call-state")!;
const subEl = document.querySelector<HTMLParagraphElement>("#call-sub")!;
const timerEl = document.querySelector<HTMLSpanElement>("#timer")!;
const logEl = document.querySelector<HTMLOListElement>("#log")!;
const connectBtn = document.querySelector<HTMLButtonElement>("#connect")!;
const disconnectBtn = document.querySelector<HTMLButtonElement>("#disconnect")!;
const libraryEl = document.querySelector<HTMLUListElement>("#library")!;
const libraryCount = document.querySelector<HTMLParagraphElement>("#library-count")!;
const meterYou = document.querySelector<HTMLDivElement>("#meter-you")!;
const meterAgent = document.querySelector<HTMLDivElement>("#meter-agent")!;
const engineInputs = [
  ...document.querySelectorAll<HTMLInputElement>('#engine-picker input[name="engine"]'),
];

const picker = mountRolePicker(
  document.querySelector<HTMLDivElement>("#role-picker")!,
  (role) => renderLibrary(libraryEl, libraryCount, role),
);
renderLibrary(libraryEl, libraryCount, picker.value());

let call: ActiveCall | null = null;
let callStartedAt = 0;
let awaitingAnswer = false;
let frame = 0;
/** In-progress user line while speech-to-text streams interim text. */
let liveUserLine: HTMLLIElement | null = null;

function selectedEngine(): Engine {
  return (engineInputs.find((i) => i.checked)?.value ?? "livekit") as Engine;
}

function setPickersDisabled(disabled: boolean) {
  picker.setDisabled(disabled);
  engineInputs.forEach((i) => (i.disabled = disabled));
}

function buildMeter(el: HTMLDivElement) {
  el.innerHTML = "<i></i>".repeat(METER_BARS);
}
buildMeter(meterYou);
buildMeter(meterAgent);

function setMeter(el: HTMLDivElement, level: number) {
  // Levels are roughly 0..1 but speech sits low; sqrt spreads it out.
  const lit = Math.round(Math.min(1, Math.sqrt(level) * 1.3) * METER_BARS);
  el.querySelectorAll("i").forEach((bar, i) => bar.classList.toggle("on", i < lit));
}

function setState(state: CallState, sub?: string) {
  stateEl.dataset.state = state;
  stateEl.textContent = STATE_LABELS[state];
  if (sub !== undefined) subEl.textContent = sub;
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function appendLine(
  role: "user" | "assistant" | "system" | "error",
  text: string,
): HTMLLIElement {
  logEl.querySelector(".call-empty")?.remove();
  const li = document.createElement("li");
  li.className = "line";
  li.dataset.role = role;
  const speaker = { user: "You", assistant: "AegisSEA", system: "", error: "Error" }[role];
  li.innerHTML = `<time></time><span class="speaker"></span><span class="text"></span>`;
  li.querySelector("time")!.textContent = callStartedAt ? clock(Date.now() - callStartedAt) : "";
  li.querySelector(".speaker")!.textContent = speaker;
  li.querySelector(".text")!.textContent = text;
  logEl.appendChild(li);
  logEl.scrollTop = logEl.scrollHeight;
  return li;
}

function upsertUserTranscript(text: string, isFinal: boolean) {
  if (!text.trim()) return;
  if (!liveUserLine) {
    liveUserLine = appendLine("user", text);
  } else {
    liveUserLine.querySelector(".text")!.textContent = text;
  }
  liveUserLine.classList.toggle("is-interim", !isFinal);
  logEl.scrollTop = logEl.scrollHeight;
  if (isFinal) {
    liveUserLine = null;
    awaitingAnswer = true;
  }
}

function appendAssistant(text: string) {
  awaitingAnswer = false;
  appendLine("assistant", text);
}

function decodeAegisChat(data: Uint8Array): AegisChatMessage | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(data)) as AegisChatMessage;
    if (parsed?.type !== "aegis.chat" || typeof parsed.text !== "string") return null;
    if (!["assistant", "user", "system"].includes(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function postWithJwt<T>(path: string, jwt: string): Promise<T> {
  const res = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
    },
    body: "{}",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
    };
    throw new Error(body.message || body.error || `${path} ${res.status}`);
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------- LiveKit

function agentParticipant(active: Room): Participant | undefined {
  return [...active.remoteParticipants.values()][0];
}

function wireRoom(active: Room) {
  // Agent answers are pushed over a reliable data topic (STT text streams alone
  // often omit final agent lines when TTS-aligned transcripts are used).
  active.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
    if (topic && topic !== AEGIS_CHAT_TOPIC) return;
    const msg = decodeAegisChat(payload);
    if (!msg) return;
    if (msg.role === "assistant") {
      appendAssistant(msg.text);
    } else if (msg.role === "user") {
      upsertUserTranscript(msg.text, true);
    } else {
      appendLine("system", msg.text);
    }
  });

  active.registerTextStreamHandler("lk.transcription", async (reader, info) => {
    const attrs = reader.info.attributes ?? {};
    const isFinal = attrs["lk.transcription_final"] !== "false";
    const text = (await reader.readAll()).trim();
    if (!text) return;
    // Prefer data-channel assistant messages; ignore noisy TTS word streams.
    if (info.identity !== active.localParticipant.identity) return;
    upsertUserTranscript(text, isFinal);
  });

  active.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind === Track.Kind.Audio) {
      const el = track.attach();
      el.dataset.lkAudio = "1";
      document.body.appendChild(el);
    }
  });

  active.on(RoomEvent.TrackUnsubscribed, (track) => {
    track.detach().forEach((el) => el.remove());
  });

  active.on(RoomEvent.Disconnected, () => {
    if (call && activeRoom === active) resetCall("Call ended.");
  });
}

let activeRoom: Room | null = null;

async function startLiveKit(jwt: string, role: string): Promise<ActiveCall> {
  const lk = await postWithJwt<{ token: string; url: string; roomName: string }>(
    "/v1/livekit/token",
    jwt,
  );
  const room = new Room({ adaptiveStream: true, dynacast: true });
  wireRoom(room);
  await room.connect(lk.url, lk.token);
  await room.localParticipant.setMicrophoneEnabled(true, {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });
  activeRoom = room;
  appendLine("system", `LiveKit: joined ${lk.roomName} as ${role}.`);
  return {
    inputLevel: () => room.localParticipant.audioLevel,
    outputLevel: () => agentParticipant(room)?.audioLevel ?? 0,
    state: () => {
      const agent = agentParticipant(room);
      if (!agent) return "connecting";
      // LiveKit Agents publish their state as a participant attribute; the local
      // guess is only a fallback (the agent stays silent on "Okay"-style turns).
      const agentState = agent.attributes["lk.agent.state"];
      if (agentState === "speaking" || agent.isSpeaking) {
        awaitingAnswer = false;
        return "speaking";
      }
      const thinking = agentState ? agentState === "thinking" : awaitingAnswer;
      return thinking ? "thinking" : "listening";
    },
    hangUp: async () => {
      activeRoom = null;
      await room.disconnect();
      document.querySelectorAll("[data-lk-audio]").forEach((el) => el.remove());
    },
  };
}

// ------------------------------------------------------------- ElevenLabs

async function startElevenLabs(jwt: string, role: string): Promise<ActiveCall> {
  // The ticket is opaque: roles stay on the server, keyed by it.
  const session = await postWithJwt<{ signedUrl: string; ticket: string }>(
    "/v1/elevenlabs/session",
    jwt,
  );
  const { Conversation } = await import("@elevenlabs/client");
  let mode: "speaking" | "listening" = "listening";
  let connected = false;
  const conversation: VoiceConversation = await Conversation.startSession({
    signedUrl: session.signedUrl,
    connectionType: "websocket",
    textOnly: false,
    customLlmExtraBody: { aegis_ticket: session.ticket },
    onConnect: () => {
      connected = true;
    },
    onMessage: ({ message, source }) => {
      if (source === "user") upsertUserTranscript(message, true);
      else appendAssistant(message);
    },
    onModeChange: ({ mode: next }) => {
      mode = next;
      if (next === "speaking") awaitingAnswer = false;
    },
    onError: (message) => appendLine("error", message),
    onDisconnect: () => {
      if (call) resetCall("Call ended.");
    },
  });
  appendLine("system", `ElevenLabs: conversation started as ${role}.`);
  return {
    inputLevel: () => conversation.getInputVolume(),
    outputLevel: () => conversation.getOutputVolume(),
    state: () => {
      if (!connected) return "connecting";
      if (mode === "speaking") return "speaking";
      return awaitingAnswer ? "thinking" : "listening";
    },
    hangUp: () => conversation.endSession(),
  };
}

// ------------------------------------------------------------------- UI

/** Drives meters, timer and state label from the active stack. */
function tick() {
  const active = call;
  if (!active) return;
  setMeter(meterYou, active.inputLevel());
  setMeter(meterAgent, active.outputLevel());
  timerEl.textContent = clock(Date.now() - callStartedAt);
  const state = active.state();
  setState(state, STATE_SUBS[state]);
  frame = requestAnimationFrame(tick);
}

function resetCall(sub: string) {
  cancelAnimationFrame(frame);
  call = null;
  activeRoom = null;
  callStartedAt = 0;
  timerEl.textContent = "00:00";
  liveUserLine = null;
  awaitingAnswer = false;
  setMeter(meterYou, 0);
  setMeter(meterAgent, 0);
  setState("idle", sub);
  connectBtn.hidden = false;
  connectBtn.disabled = false;
  disconnectBtn.hidden = true;
  setPickersDisabled(false);
}

async function hangUp() {
  const active = call;
  const startedAt = callStartedAt;
  call = null;
  await active?.hangUp().catch((err: unknown) => console.error(err));
  if (startedAt) appendLine("system", `Call ended after ${clock(Date.now() - startedAt)}.`);
  resetCall("Call ended.");
}

connectBtn.addEventListener("click", async () => {
  const role = picker.value();
  const engine = selectedEngine();
  connectBtn.disabled = true;
  setPickersDisabled(true);
  setState("connecting", "Requesting a session and connecting.");
  try {
    const jwt = await mintDevToken(role);
    const next =
      engine === "livekit" ? await startLiveKit(jwt, role) : await startElevenLabs(jwt, role);
    call = next;
    callStartedAt = Date.now();
    connectBtn.hidden = true;
    disconnectBtn.hidden = false;
    frame = requestAnimationFrame(tick);
  } catch (err) {
    console.error(err);
    resetCall(SETUP_HINTS[engine]);
    setState("error");
    appendLine("error", err instanceof Error ? err.message : "connect_failed");
  }
});

disconnectBtn.addEventListener("click", () => {
  void hangUp();
});
