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

type CallState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "error";

const STATE_LABELS: Record<CallState, string> = {
  idle: "Not connected",
  connecting: "Connecting",
  listening: "Listening",
  thinking: "Looking it up",
  speaking: "AegisSEA is speaking",
  error: "Call failed",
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

const picker = mountRolePicker(
  document.querySelector<HTMLDivElement>("#role-picker")!,
  (role) => renderLibrary(libraryEl, libraryCount, role),
);
renderLibrary(libraryEl, libraryCount, picker.value());

let room: Room | null = null;
let callStartedAt = 0;
let awaitingAnswer = false;
let frame = 0;
/** In-progress user line while speech-to-text streams interim text. */
let liveUserLine: HTMLLIElement | null = null;

function buildMeter(el: HTMLDivElement) {
  el.innerHTML = "<i></i>".repeat(METER_BARS);
}
buildMeter(meterYou);
buildMeter(meterAgent);

function setMeter(el: HTMLDivElement, level: number) {
  // audioLevel is roughly 0..1 but speech sits low; sqrt spreads it out.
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

async function mintLiveKit(jwt: string): Promise<{
  token: string;
  url: string;
  roomName: string;
}> {
  const res = await fetch(`${apiBase}/v1/livekit/token`, {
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
    throw new Error(body.message || body.error || `livekit token ${res.status}`);
  }
  return (await res.json()) as { token: string; url: string; roomName: string };
}

function agentParticipant(active: Room): Participant | undefined {
  return [...active.remoteParticipants.values()][0];
}

/** Drives meters, timer and state label from LiveKit's own participant data. */
function tick() {
  const active = room;
  if (!active) return;
  const agent = agentParticipant(active);
  setMeter(meterYou, active.localParticipant.audioLevel);
  setMeter(meterAgent, agent?.audioLevel ?? 0);
  timerEl.textContent = clock(Date.now() - callStartedAt);

  // LiveKit Agents publish their state as a participant attribute; the local
  // guess is only a fallback (the agent stays silent on "Okay"-style turns).
  const agentState = agent?.attributes["lk.agent.state"];
  const thinking = agentState ? agentState === "thinking" : awaitingAnswer;
  if (!agent) {
    setState("connecting", "Waiting for the agent to join the room.");
  } else if (agentState === "speaking" || agent.isSpeaking) {
    awaitingAnswer = false;
    setState("speaking", "Talk over it with a few words to interrupt.");
  } else if (thinking) {
    setState("thinking", "Guardrails, retrieval and answer are running.");
  } else {
    setState("listening", "Ask a policy question.");
  }
  frame = requestAnimationFrame(tick);
}

function wireRoom(active: Room) {
  // Agent answers are pushed over a reliable data topic (STT text streams alone
  // often omit final agent lines when TTS-aligned transcripts are used).
  active.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
    if (topic && topic !== AEGIS_CHAT_TOPIC) return;
    const msg = decodeAegisChat(payload);
    if (!msg) return;
    if (msg.role === "assistant") {
      awaitingAnswer = false;
      appendLine("assistant", msg.text);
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
    if (room === active) resetCall("Call ended.");
  });
}

function cleanupAudio() {
  document.querySelectorAll<HTMLMediaElement>("[data-lk-audio]").forEach((el) => el.remove());
}

function resetCall(sub: string) {
  cancelAnimationFrame(frame);
  room = null;
  callStartedAt = 0;
  timerEl.textContent = "00:00";
  cleanupAudio();
  liveUserLine = null;
  awaitingAnswer = false;
  setMeter(meterYou, 0);
  setMeter(meterAgent, 0);
  setState("idle", sub);
  connectBtn.hidden = false;
  connectBtn.disabled = false;
  disconnectBtn.hidden = true;
  picker.setDisabled(false);
}

async function hangUp() {
  const active = room;
  room = null;
  await active?.disconnect();
  if (callStartedAt) appendLine("system", `Call ended after ${clock(Date.now() - callStartedAt)}.`);
  resetCall("Call ended.");
}

connectBtn.addEventListener("click", async () => {
  const role = picker.value();
  connectBtn.disabled = true;
  picker.setDisabled(true);
  setState("connecting", "Requesting tokens and joining the room.");
  try {
    const jwt = await mintDevToken(role);
    const lk = await mintLiveKit(jwt);
    const next = new Room({ adaptiveStream: true, dynacast: true });
    wireRoom(next);
    await next.connect(lk.url, lk.token);
    await next.localParticipant.setMicrophoneEnabled(true, {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    });
    room = next;
    callStartedAt = Date.now();
    connectBtn.hidden = true;
    disconnectBtn.hidden = false;
    appendLine("system", `Joined ${lk.roomName} as ${role}.`);
    frame = requestAnimationFrame(tick);
  } catch (err) {
    console.error(err);
    resetCall("Needs the API, the voice worker, and LIVEKIT, DEEPGRAM and CARTESIA keys.");
    setState("error");
    appendLine("error", err instanceof Error ? err.message : "connect_failed");
  }
});

disconnectBtn.addEventListener("click", () => {
  void hangUp();
});
