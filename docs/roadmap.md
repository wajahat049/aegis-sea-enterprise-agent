# Roadmap

## Phase 1 — RBAC hybrid retrieval (done)

Secure hybrid retrieval, RLS, canaries, ablation paper v0.1.

## Phase 2 — Bedrock answers + golden evals (done)

- `POST /v1/chat` with Zod citations + citation-ID verification
- `ANSWER_PROVIDER=fake|bedrock`
- `evals/datasets/golden_qa.json` + `npm run golden-eval`

## Phase 3 — Guardrails via Terraform (done)

- `infra/` Bedrock Guardrail (PII + NRIC/MyKad regex + denied topics)
- `GUARDRAILS_MODE=noop|bedrock` on chat I/O
- See [docs/guardrails.md](guardrails.md)

## Phase 4 — Cost metering (done)

- `cost_events` table + logger on chat/voice routes
- `npm run cost-report`

## Phase 5 — English voice (done)

- `POST /v1/livekit/token` (auth + same-origin CSRF); roles in participant metadata only
- LiveKit Agents worker (`npm run voice-agent`): Deepgram STT → `handleVoiceTurn` / RAG → Cartesia TTS
- UI: `/voice.html` (livekit-client)

## Phase 6 — Bahasa Melayu + code-switching (future)

- Query rewrite to English for keyword path; Malay corpus; paper v0.2
- **Exit:** Malay faithfulness ≥ 0.8; 0% leak on Malay attacks (secure path)
