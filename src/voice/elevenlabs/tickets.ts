import { randomBytes } from "node:crypto";
import type { AuthUser } from "../../api/auth.js";

/**
 * Voice session tickets for the ElevenLabs path.
 *
 * ElevenLabs forwards whatever the browser puts in `custom_llm_extra_body`, so
 * roles cannot travel that way. The browser only receives an opaque, random
 * ticket; the roles it maps to stay in this process, taken from the verified JWT.
 * In-memory: tickets die with the API process, and a multi-instance deployment
 * would need a shared store (Postgres or Redis).
 */

export const TICKET_TTL_MS = 30 * 60_000;
const MAX_TICKETS = 5_000;
const TICKET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type TicketEntry = { user: AuthUser; expiresAt: number };

const tickets = new Map<string, TicketEntry>();

function prune(now: number): void {
  for (const [ticket, entry] of tickets) {
    if (entry.expiresAt <= now) tickets.delete(ticket);
  }
}

export function issueVoiceTicket(
  user: AuthUser,
  now = Date.now(),
): { ticket: string; expiresAt: number } {
  prune(now);
  if (tickets.size >= MAX_TICKETS) {
    throw new Error("voice_ticket_capacity");
  }
  const ticket = randomBytes(32).toString("base64url");
  const expiresAt = now + TICKET_TTL_MS;
  tickets.set(ticket, {
    user: { sub: user.sub, roles: [...user.roles] },
    expiresAt,
  });
  return { ticket, expiresAt };
}

/** Roles for a ticket this server issued, or null if unknown, malformed or expired. */
export function resolveVoiceTicket(
  ticket: unknown,
  now = Date.now(),
): AuthUser | null {
  if (typeof ticket !== "string" || !TICKET_PATTERN.test(ticket)) return null;
  const entry = tickets.get(ticket);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    tickets.delete(ticket);
    return null;
  }
  return { sub: entry.user.sub, roles: [...entry.user.roles] };
}

export function resetVoiceTickets(): void {
  tickets.clear();
}
