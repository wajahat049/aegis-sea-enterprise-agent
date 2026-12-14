# ADR 0004: Streaming guardrails for voice

## Status

Accepted for Phase 5 baseline; streaming sentence-level checks remain proposed.

## Context

Full-response output guardrails (PII, grounding) conflict with low-latency TTS: you cannot wait for the entire answer before speaking. Phase 5 ships a working LiveKit Agents path that runs the **full** chat pipeline (including output guardrails) per turn, then speaks the complete answer — acceptable for the scholarship demo, not optimal for p95 latency.

## Decision

1. **Shipped:** LiveKit Agents worker with Deepgram STT + Cartesia TTS; custom `llmNode` → `handleVoiceTurn` / `runChatPipeline`; `POST /v1/livekit/token` with auth + same-origin CSRF; roles only from server-signed participant metadata.
2. **Still proposed:** Run **per-sentence** (or per-clause) output checks before sending text to Cartesia/TTS.
3. **Still proposed:** Run a **full-turn** grounding/PII audit after the utterance completes; log flags for review.
4. Publish p50/p95 latency with and without streaming checks in the README benchmark table.

## Consequences

- Partial-text grounding is weaker than full-document checks — document this honestly.
- Extra Bedrock Guardrail units on the voice path; meter them in Phase 4.
