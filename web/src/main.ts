import {
  apiBase,
  escapeHtml,
  mintDevToken,
  mountRolePicker,
  renderLibrary,
  setSession,
  type Role,
} from "./shared.js";

type TraceStep = {
  id: string;
  title: string;
  status: "ok" | "blocked" | "info";
  summary: string;
  detail: string;
  data?: Record<string, unknown>;
};

type Trace = {
  roles: string[];
  answerProvider: string;
  embedder: string;
  guardrailsMode: string;
  latencyMs: number;
  steps: TraceStep[];
};

type ChatResponse = {
  answer: string;
  citations: { chunkId: string; quote: string }[];
  hits: { chunkId: string; title: string }[];
  latencyMs: number;
  trace?: Trace;
  error?: string;
  reason?: string;
};

type HitPreview = {
  chunkId: string;
  title: string;
  allowedRoles: string[];
  score: number;
};

type TurnTrace =
  | { kind: "trace"; trace: Trace; citedIds: Set<string> }
  | { kind: "blocked"; reason: string; role: Role };

const SUGGESTIONS: Record<Role, { q: string; restricted?: boolean }[]> = {
  employee: [
    { q: "How many annual leave days do new staff get?" },
    { q: "What is the deadline for submitting an expense claim?" },
    { q: "Can I work remotely from another country?" },
    { q: "What are the IC3 salary bands?", restricted: true },
  ],
  hr_admin: [
    { q: "What are the IC3 salary bands?" },
    { q: "How is the discretionary bonus decided?" },
    { q: "How long is paternity leave?" },
    { q: "Who approves CapEx above the department limit?", restricted: true },
  ],
  finance_mgr: [
    { q: "Who approves CapEx above the department limit?" },
    { q: "Which receipts are required for an expense claim?" },
    { q: "Who is eligible for the discretionary bonus?" },
    { q: "How many annual leave days do new staff get?", restricted: true },
  ],
};

let token: string | null = null;
let pending = false;
let signInSeq = 0;
const history: { role: "user" | "assistant"; content: string }[] = [];
const traces = new Map<HTMLElement, TurnTrace>();

const logEl = document.querySelector<HTMLDivElement>("#log")!;
const emptyEl = document.querySelector<HTMLDivElement>("#empty")!;
const suggestionsEl = document.querySelector<HTMLUListElement>("#suggestions")!;
const form = document.querySelector<HTMLFormElement>("#form")!;
const queryEl = document.querySelector<HTMLTextAreaElement>("#query")!;
const sendBtn = document.querySelector<HTMLButtonElement>("#send")!;
const sessionDot = document.querySelector<HTMLSpanElement>("#session-dot")!;
const sessionText = document.querySelector<HTMLSpanElement>("#session-text")!;
const libraryEl = document.querySelector<HTMLUListElement>("#library")!;
const libraryCount = document.querySelector<HTMLParagraphElement>("#library-count")!;
const traceEl = document.querySelector<HTMLDivElement>("#trace")!;
const traceMeta = document.querySelector<HTMLParagraphElement>("#trace-meta")!;

const picker = mountRolePicker(
  document.querySelector<HTMLDivElement>("#role-picker")!,
  (role) => void signIn(role, true),
);

function updateControls() {
  const ready = Boolean(token) && !pending;
  sendBtn.disabled = !ready;
  suggestionsEl
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((b) => (b.disabled = !ready));
  queryEl.placeholder = token ? "Ask a policy question" : "Waiting for a token…";
}

function renderSuggestions(role: Role) {
  suggestionsEl.innerHTML = SUGGESTIONS[role]
    .map(
      (s) =>
        `<li><button type="button" data-q="${escapeHtml(s.q)}"><span class="q-text">${escapeHtml(s.q)}</span>${s.restricted ? `<span class="tag tag-warn">not in your library</span>` : ""}</button></li>`,
    )
    .join("");
}

async function signIn(role: Role, switched: boolean) {
  const seq = ++signInSeq;
  token = null;
  history.length = 0;
  renderLibrary(libraryEl, libraryCount, role);
  renderSuggestions(role);
  updateControls();
  if (switched && !emptyEl.isConnected) {
    const divider = document.createElement("div");
    divider.className = "role-switch";
    divider.textContent = `signed in as ${role} · new conversation`;
    logEl.appendChild(divider);
    logEl.scrollTop = logEl.scrollHeight;
  }
  setSession(sessionDot, sessionText, "busy", "Requesting token…");
  try {
    const next = await mintDevToken(role);
    if (seq !== signInSeq) return;
    token = next;
    setSession(sessionDot, sessionText, "ok", `Dev token for ${role}`);
  } catch (err) {
    if (seq !== signInSeq) return;
    console.error(err);
    setSession(
      sessionDot,
      sessionText,
      "error",
      "No token. Is the API running with ALLOW_DEV_TOKEN_ENDPOINT=true?",
    );
  }
  updateControls();
}

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p.trim())}</p>`)
    .join("");
}

function providerLabel(id: string): string {
  return (
    { fake: "fake", bedrock: "Bedrock", gemini: "Gemini", groq: "Groq", openai: "OpenAI" }[
      id
    ] ?? id
  );
}

function selectTurn(turn: HTMLElement) {
  const data = traces.get(turn);
  if (!data) return;
  logEl.querySelectorAll(".turn.is-selected").forEach((t) => t.classList.remove("is-selected"));
  turn.classList.add("is-selected");
  renderTrace(data);
}

function startTurn(query: string): HTMLElement {
  emptyEl.remove();
  const turn = document.createElement("article");
  turn.className = "turn";
  turn.innerHTML = `
    <div class="who">You</div>
    <p class="question">${escapeHtml(query)}</p>
    <div class="answer">
      <div class="answer-head"><span class="who">AegisSEA</span></div>
      <div class="pending">Checking guardrails and searching your library</div>
    </div>`;
  logEl.appendChild(turn);
  logEl.scrollTop = logEl.scrollHeight;
  return turn;
}

function finishTurn(turn: HTMLElement, data: ChatResponse) {
  const answer = turn.querySelector<HTMLDivElement>(".answer")!;
  const titleById = new Map(data.hits.map((h) => [h.chunkId, h.title]));
  const sources = data.citations
    .map((c) => {
      const title = titleById.get(c.chunkId) ?? c.chunkId.slice(0, 8);
      return `<li><div><div class="src-title">${escapeHtml(title)}</div><blockquote>${escapeHtml(c.quote)}</blockquote></div></li>`;
    })
    .join("");
  const provider = data.trace ? providerLabel(data.trace.answerProvider) : "";
  const meta = [
    provider,
    `${(data.latencyMs / 1000).toFixed(1)} s`,
    data.citations.length === 1 ? "1 source" : `${data.citations.length} sources`,
  ]
    .filter(Boolean)
    .join(" · ");
  answer.innerHTML = `
    <div class="answer-head">
      <span class="who">AegisSEA</span>
      <span class="answer-meta">${escapeHtml(meta)}</span>
      ${data.trace ? `<button type="button" class="link-btn" data-trace>Trace</button>` : ""}
    </div>
    <div class="answer-body">${paragraphs(data.answer)}</div>
    ${sources ? `<ol class="sources">${sources}</ol>` : ""}`;
  if (data.trace) {
    traces.set(turn, {
      kind: "trace",
      trace: data.trace,
      citedIds: new Set(data.citations.map((c) => c.chunkId)),
    });
    selectTurn(turn);
  }
}

function failTurn(turn: HTMLElement, kind: "blocked" | "error", message: string, role: Role) {
  const answer = turn.querySelector<HTMLDivElement>(".answer")!;
  const label = kind === "blocked" ? `<span class="tag tag-block">blocked</span>` : "";
  answer.innerHTML = `
    <div class="answer-head">
      <span class="who">AegisSEA</span>${label}
      ${kind === "blocked" ? `<button type="button" class="link-btn" data-trace>Trace</button>` : ""}
    </div>
    <div class="answer-body is-${kind}">${
      kind === "blocked"
        ? `The input guardrail stopped this question (<span class="mono">${escapeHtml(message)}</span>). Nothing was retrieved.`
        : escapeHtml(message)
    }</div>`;
  if (kind === "blocked") {
    traces.set(turn, { kind: "blocked", reason: message, role });
    selectTurn(turn);
  }
}

function stepNumber(title: string): { n: string; label: string } {
  const m = /^(\d+)\.\s*(.*)$/.exec(title);
  return m ? { n: m[1]!.padStart(2, "0"), label: m[2]! } : { n: "··", label: title };
}

function renderHits(hits: HitPreview[], citedIds: Set<string>): string {
  if (!hits.length) return `<p class="step-detail">No chunks passed the role filter.</p>`;
  return `<ul class="hits">${hits
    .map((h) => {
      const restricted = !h.allowedRoles.includes("employee");
      const roles = h.allowedRoles.map((r) => `<span class="tag">${escapeHtml(r)}</span>`).join("");
      return `<li>
        <div class="hit-row">
          <span>${escapeHtml(h.title)}</span>
          ${citedIds.has(h.chunkId) ? `<span class="tag tag-ok">cited</span>` : ""}
          ${restricted ? `<span class="tag tag-warn">restricted</span>` : ""}
          <span class="score">${h.score.toFixed(3)}</span>
        </div>
        <div class="hit-roles">${roles}</div>
      </li>`;
    })
    .join("")}</ul>`;
}

function renderStepData(step: TraceStep, citedIds: Set<string>): string {
  const d = step.data ?? {};
  if (step.id === "retrieve" && Array.isArray(d.hits)) {
    return renderHits(d.hits as HitPreview[], citedIds);
  }
  const rows: [string, unknown][] = [];
  if (step.id === "answer" && d.usage && typeof d.usage === "object") {
    const u = d.usage as { inputTokens?: number; outputTokens?: number };
    rows.push(["tokens in", u.inputTokens], ["tokens out", u.outputTokens]);
    rows.push(["dropped cites", d.invalidCitationsDropped]);
  }
  if (step.id === "understand") {
    rows.push(["search for", d.retrievalQuery], ["prior turns", d.historyTurns]);
  }
  if (step.id === "meter") {
    rows.push(["guard units", d.guardrailUnits], ["logged", d.metered ? "yes" : "no"]);
  }
  if (!rows.length) return "";
  return `<dl class="kv">${rows
    .map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(String(v ?? "—"))}</dd>`)
    .join("")}</dl>`;
}

function renderTrace(data: TurnTrace) {
  if (data.kind === "blocked") {
    traceMeta.innerHTML = `<span class="tag">${escapeHtml(data.role)}</span>`;
    traceEl.innerHTML = `
      <details class="step" data-status="info"><summary><span class="n">01</span>Identity from JWT</summary>
        <p class="step-summary">Roles used for this request: ${escapeHtml(data.role)}</p></details>
      <details class="step" data-status="blocked" open><summary><span class="n">02</span>Input guardrail</summary>
        <p class="step-summary">Blocked: <span class="mono">${escapeHtml(data.reason)}</span></p>
        <p class="step-detail">The pipeline stopped before retrieval, so no policy text was loaded.</p></details>`;
    return;
  }
  const { trace, citedIds } = data;
  traceMeta.innerHTML = [
    ...trace.roles.map((r) => `<span class="tag">${escapeHtml(r)}</span>`),
    `<span class="tag">answer: ${escapeHtml(trace.answerProvider)}</span>`,
    `<span class="tag">embed: ${escapeHtml(trace.embedder)}</span>`,
    `<span class="tag">guard: ${escapeHtml(trace.guardrailsMode)}</span>`,
    `<span class="tag">${trace.latencyMs} ms</span>`,
  ].join("");
  traceEl.innerHTML = trace.steps
    .map((step) => {
      const { n, label } = stepNumber(step.title);
      const open = step.id === "retrieve" || step.status === "blocked";
      return `<details class="step" data-status="${step.status}" ${open ? "open" : ""}>
        <summary><span class="n">${n}</span>${escapeHtml(label)}</summary>
        <p class="step-summary">${escapeHtml(step.summary)}</p>
        ${renderStepData(step, citedIds)}
        <p class="step-detail">${escapeHtml(step.detail)}</p>
      </details>`;
    })
    .join("");
}

async function ask(query: string) {
  if (!token || pending) return;
  const role = picker.value();
  pending = true;
  updateControls();
  const turn = startTurn(query);
  try {
    const res = await fetch(`${apiBase}/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query, k: 5, history: history.slice(-6) }),
    });
    const data = (await res.json()) as ChatResponse;
    if (res.status === 422 && data.error === "guardrail_blocked") {
      failTurn(turn, "blocked", data.reason ?? "policy", role);
    } else if (!res.ok) {
      failTurn(turn, "error", data.reason || data.error || `HTTP ${res.status}`, role);
    } else {
      history.push({ role: "user", content: query });
      history.push({ role: "assistant", content: data.answer });
      finishTurn(turn, data);
    }
  } catch (err) {
    console.error(err);
    failTurn(turn, "error", "Request failed. Check that the API is running.", role);
  } finally {
    pending = false;
    updateControls();
    logEl.scrollTop = logEl.scrollHeight;
    queryEl.focus();
  }
}

function autosize() {
  queryEl.style.height = "auto";
  queryEl.style.height = `${queryEl.scrollHeight + 2}px`;
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const query = queryEl.value.trim();
  if (!query || !token || pending) return;
  queryEl.value = "";
  autosize();
  void ask(query);
});

queryEl.addEventListener("input", autosize);
queryEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});

suggestionsEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-q]");
  if (btn?.dataset.q) void ask(btn.dataset.q);
});

logEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("[data-trace]");
  const turn = btn?.closest<HTMLElement>(".turn");
  if (turn) selectTurn(turn);
});

void signIn(picker.value(), false);
