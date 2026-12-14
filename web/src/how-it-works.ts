const playBtn = document.querySelector<HTMLButtonElement>("#play")!;
const replayBtn = document.querySelector<HTMLButtonElement>("#replay")!;
const roleEl = document.querySelector<HTMLSelectElement>("#demo-role")!;
const caption = document.querySelector<HTMLParagraphElement>("#caption")!;
const packet = document.querySelector<SVGGElement>("#packet")!;
const packetLabel = document.querySelector<SVGTextElement>(".packet-label")!;
const salaryDoc = document.querySelector<SVGGElement>("#doc-salary")!;
const leaveDoc = document.querySelector<SVGGElement>("#doc-leave")!;
const outcome = document.querySelector<SVGGElement>("#outcome")!;
const outcomeText = document.querySelector<SVGTextElement>("#outcome-text")!;

const nodes = {
  user: document.querySelector<SVGGElement>("#node-user")!,
  api: document.querySelector<SVGGElement>("#node-api")!,
  guard: document.querySelector<SVGGElement>("#node-guard")!,
  db: document.querySelector<SVGGElement>("#node-db")!,
  llm: document.querySelector<SVGGElement>("#node-llm")!,
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let packetX = 178;
let packetY = 254;

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, reduceMotion ? Math.min(ms, 60) : ms);
  });
}

function setCaption(text: string) {
  caption.textContent = text;
}

function clearLit() {
  Object.values(nodes).forEach((n) => n.classList.remove("is-lit"));
}

function lit(...keys: (keyof typeof nodes)[]) {
  clearLit();
  keys.forEach((k) => nodes[k].classList.add("is-lit"));
}

function placePacket(x: number, y: number) {
  packetX = x;
  packetY = y;
  packet.setAttribute("transform", `translate(${x} ${y})`);
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function movePacket(x: number, y: number, duration = 750) {
  if (reduceMotion) {
    placePacket(x, y);
    return Promise.resolve();
  }
  const x0 = packetX;
  const y0 = packetY;
  const start = performance.now();
  return new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = easeOutCubic(t);
      placePacket(x0 + (x - x0) * e, y0 + (y - y0) * e);
      if (t < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
}

function resetScene(role: string) {
  clearLit();
  packet.classList.remove("is-hidden");
  packetLabel.textContent = "Q";
  placePacket(178, 254);
  leaveDoc.setAttribute("class", "doc");
  salaryDoc.setAttribute("class", "doc");
  outcome.classList.remove("is-ok", "is-block");
  outcomeText.textContent = "…";
  setCaption(
    role === "hr_admin"
      ? "Ready: hr_admin asking about salary bands."
      : "Ready: employee asking about annual leave.",
  );
}

async function runAnimation() {
  const role = roleEl.value === "hr_admin" ? "hr_admin" : "employee";
  playBtn.disabled = true;
  replayBtn.hidden = true;
  roleEl.disabled = true;
  resetScene(role);

  const question =
    role === "hr_admin"
      ? "What are the IC3 salary bands?"
      : "How many annual leave days for new staff?";

  setCaption(`User asks: “${question}”`);
  lit("user");
  packetLabel.textContent = "Q";
  await sleep(900);

  setCaption("JWT verified at the API — roles from the token only");
  await movePacket(315, 254);
  lit("api");
  await sleep(900);

  setCaption("Input guardrail scans the question");
  await movePacket(515, 154);
  lit("guard");
  await sleep(850);

  setCaption("Hybrid retrieval in Postgres (vectors + keywords + RRF) under RLS");
  await movePacket(515, 360);
  lit("db");
  await sleep(450);

  leaveDoc.setAttribute("class", "doc ok");
  if (role === "employee") {
    salaryDoc.setAttribute("class", "doc blocked");
    setCaption("RLS: Leave allowed · Salary blocked for employee");
  } else {
    salaryDoc.setAttribute("class", "doc ok");
    setCaption("RLS: hr_admin can retrieve Leave and Salary");
  }
  await sleep(1400);

  setCaption("Answer model cites only retrieved chunk IDs");
  packetLabel.textContent = "A";
  await movePacket(735, 254);
  lit("llm");
  await sleep(900);

  setCaption("Output guardrail + metering — response returns to the user");
  await movePacket(870, 254);
  outcome.classList.add("is-ok");
  outcomeText.textContent = "Reply";
  await sleep(700);

  setCaption(
    role === "employee"
      ? "Finished. Switch to hr_admin and Replay to see Salary unlock."
      : "Finished. Same pipeline — only the JWT role changed the DB results.",
  );

  playBtn.disabled = false;
  replayBtn.hidden = false;
  roleEl.disabled = false;
}

playBtn.addEventListener("click", () => {
  void runAnimation();
});

replayBtn.addEventListener("click", () => {
  void runAnimation();
});

roleEl.addEventListener("change", () => {
  resetScene(roleEl.value);
  replayBtn.hidden = true;
});

resetScene("employee");
