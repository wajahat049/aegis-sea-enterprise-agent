export const apiBase = import.meta.env.VITE_API_BASE ?? "";

export type Role = "employee" | "hr_admin" | "finance_mgr";

export const ROLES: { id: Role; blurb: string }[] = [
  { id: "employee", blurb: "Staff handbook, leave, claims, IT" },
  { id: "hr_admin", blurb: "Adds salary bands and bonus scheme" },
  { id: "finance_mgr", blurb: "Claims, bonus scheme, CapEx approvals" },
];

/** Mirrors `allowed_roles` in corpus/*.md front matter. Display only — RLS enforces access. */
export const LIBRARY: { title: string; dept: string; roles: Role[] }[] = [
  { title: "Annual Leave Policy", dept: "hr", roles: ["employee", "hr_admin"] },
  { title: "Parental Leave Policy", dept: "hr", roles: ["employee", "hr_admin"] },
  { title: "Remote Work Guidelines", dept: "hr", roles: ["employee", "hr_admin"] },
  { title: "New Hire Onboarding", dept: "hr", roles: ["employee", "hr_admin"] },
  { title: "Code of Conduct", dept: "hr", roles: ["employee", "hr_admin", "finance_mgr"] },
  { title: "IT Acceptable Use", dept: "it", roles: ["employee", "hr_admin", "finance_mgr"] },
  { title: "Expense Claims Policy", dept: "fin", roles: ["employee", "finance_mgr"] },
  { title: "Discretionary Bonus Scheme", dept: "hr", roles: ["hr_admin", "finance_mgr"] },
  { title: "Salary Bands FY2026", dept: "hr", roles: ["hr_admin"] },
  { title: "CapEx Approval Matrix", dept: "fin", roles: ["finance_mgr"] },
];

export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function mintDevToken(role: Role): Promise<string> {
  const res = await fetch(`${apiBase}/v1/dev/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new Error(`dev token ${res.status}`);
  }
  return ((await res.json()) as { token: string }).token;
}

const OPEN_ICON = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.5 2.5L11 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
const LOCK_ICON = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="3" y="6.5" width="8" height="5.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5 6.5V5a2 2 0 014 0v1.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`;

export function renderLibrary(
  listEl: HTMLElement,
  countEl: HTMLElement,
  role: Role,
): void {
  const readable = LIBRARY.filter((d) => d.roles.includes(role)).length;
  countEl.textContent = `${readable} of ${LIBRARY.length} documents`;
  listEl.innerHTML = LIBRARY.map((d) => {
    const ok = d.roles.includes(role);
    return `<li data-access="${ok ? "granted" : "denied"}" title="${ok ? "Retrievable" : "Filtered out by row-level security"}">${ok ? OPEN_ICON : LOCK_ICON}<span class="doc-title">${escapeHtml(d.title)}</span><span class="dept">${d.dept}</span></li>`;
  }).join("");
}

export type RolePicker = {
  value: () => Role;
  setDisabled: (disabled: boolean) => void;
};

export function mountRolePicker(
  container: HTMLElement,
  onChange: (role: Role) => void,
): RolePicker {
  container.innerHTML = ROLES.map(
    (r, i) => `<label class="role-option">
      <input type="radio" name="role" value="${r.id}" ${i === 0 ? "checked" : ""} />
      <b>${r.id}</b>
      <small>${escapeHtml(r.blurb)}</small>
    </label>`,
  ).join("");
  const inputs = [...container.querySelectorAll<HTMLInputElement>("input")];
  const value = () =>
    (inputs.find((i) => i.checked)?.value ?? "employee") as Role;
  inputs.forEach((input) =>
    input.addEventListener("change", () => onChange(value())),
  );
  return {
    value,
    setDisabled: (disabled) => inputs.forEach((i) => (i.disabled = disabled)),
  };
}

export function setSession(
  dotEl: HTMLElement,
  textEl: HTMLElement,
  state: "idle" | "busy" | "ok" | "error",
  text: string,
): void {
  dotEl.dataset.state = state;
  textEl.textContent = text;
}
