# ADR 0001: TypeScript stack

## Status

Accepted

## Context

AegisSEA needs a single primary language for API, ingestion, retrieval, evals, and (later) LiveKit Agents. The author wants Zod-validated structured outputs and strong typing for security-sensitive boundaries (JWT claims, retrieve body).

## Decision

Use **TypeScript** with **Node.js**, **Fastify**, **Zod**, **Vitest**, and **jose** for JWTs. Target **LiveKit Agents for Node** in Phase 5.

## Consequences

- Shared types between API and evals.
- If a LiveKit plugin is missing in Node later, document a thin Python voice worker in a new ADR — do not silently fork the whole backend.
