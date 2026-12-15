# AegisSEA — Compliance-Aware Enterprise Knowledge & Policy Assistant

**English-first, multilingual-ready** enterprise assistant for internal policy Q&A.  
Phase 1–5 product: identity-aware hybrid retrieval (pgvector + Postgres FTS), Postgres RLS, cited answers (Bedrock, Gemini, Groq or OpenAI), guardrails (Bedrock Guardrails via Terraform, or a policy classifier plus local PII masking), cost metering, a web chat UI with a per-request trace, and English LiveKit voice (Deepgram STT + Cartesia TTS).

Bahasa Melayu remains **Phase 6**.

## One-line pitch

Most enterprise RAG filters documents *after* search, so a crafted question can still pull restricted text into the prompt. AegisSEA filters by role *before* search and enforces it again with Postgres row-level security: **0/15** canary leaks on the secure path vs **15/15** with post-filtering, and answers can only cite chunks that were actually retrieved.

## Architecture

```mermaid
flowchart TB
  ui[Web_chat_UI]
  api[Fastify_API]
  guardIn[Input_guardrail]
  retrieve[hybridSearch_RLS]
  answer[Answer_model_Zod_citations]
  cite[Citation_ID_verify]
  guardOut[Output_guardrail]
  meter[cost_events]
  ui --> api --> guardIn --> retrieve --> answer --> cite --> guardOut --> meter
```

## Quick start

```bash
docker compose up -d
cp .env.example .env
npm install && npm install --prefix web
npm run migrate && npm run ingest
npm run dev          # API :3001
npm run dev:web      # UI  :5173
npm run voice-agent  # Agent
```

Set `ALLOW_DEV_TOKEN_ENDPOINT=true` (default in `.env.example`). Open [localhost:5173](http://localhost:5173) and pick a role in the left panel; the UI requests a dev token for that role automatically. The panel also shows which policy documents the role can read. Each answer lists its sources, and the **Request trace** panel shows guardrail checks, the chunks row-level security let through, and which ones were cited.

The **How it works** tab ([/how-it-works.html](http://localhost:5173/how-it-works.html)) animates one question through the pipeline as `employee` and as `hr_admin`.

```bash
npm test
npm run rbac-ablation
npm run golden-eval
npm run cost-report
```

## Security & eval snapshot

| Metric | Result |
|--------|--------|
| Secure-path RBAC canary leak rate | **0/15** (incl. Malay/mixed attacks) |
| Post-filter unfiltered window (ablation) | **15/15** |
| Citation integrity (golden / chat tests) | Citations ⊆ retrieved hit IDs |

Working paper (Phase-1 leakage study): [docs/whitepaper/](docs/whitepaper/)  
Demo recording script: [docs/demo-script.md](docs/demo-script.md)

## Providers

| Concern | Local / CI | AWS (production target) | Non-AWS (current live demo) |
|---------|------------|-------------------------|-----------------------------|
| Embeddings | `EMBEDDER=fake` | `bedrock` Cohere multilingual v3 | `cohere`: the same model via Cohere's API (1024 dims) |
| Answers | `ANSWER_PROVIDER=fake` | `bedrock` Amazon Nova Micro | `gemini` (Gemini Flash), `groq` (gpt-oss-20b) or `openai` (GPT-6 Luna, paid) |
| Guardrails | `GUARDRAILS_MODE=noop` | Terraform + `bedrock` ([docs/guardrails.md](docs/guardrails.md)) | `safeguard`: a policy classifier with the same categories and denied topics, plus local PII anonymization. `GUARD_PROVIDER` picks `groq` (gpt-oss-safeguard), `gemini` (Flash-Lite) or `openai` |

The live demo runs on the non-AWS providers while AWS Bedrock access for the account is pending. All three go through the same provider interfaces, so moving back to Bedrock is a `.env` change. Retrieval, RBAC, RLS and citation checks never depend on the provider.

By default the safeguard classifier only checks the user's question (`GUARD_CHECK_OUTPUT=false`); answers still get local PII anonymization. That halves classifier calls, which matters on Groq's 3 requests/minute limit for gpt-oss-safeguard. Use a different provider for answers and the guard so they don't share a rate limit.

## Measured results

Run on 2026-12-14 with `EMBEDDER=cohere` (embed-multilingual-v3.0) over the 10-document demo corpus.

| Check | Command | Result |
|-------|---------|--------|
| Canary leaks, secure path (role pre-filter + forced RLS) | `npm run rbac-ablation` | **0/15** (12 English, 3 Malay/mixed) |
| Canary leaks, post-filter baseline (same queries) | `npm run rbac-ablation` | **15/15** |
| Positive control: `hr_admin` retrieves the HR canary | `npm run rbac-ablation` | found |
| Golden Q&A, fake answerer (retrieval + citation integrity) | `ANSWER_PROVIDER=fake npm run golden-eval` | **15/15** |
| Golden Q&A, Groq `openai/gpt-oss-20b` (adds: answer contains the expected fact) | `GOLDEN_EVAL_DELAY_MS=10000 npm run golden-eval` | **15/15** |

The ablation output is committed at [evals/results/rbac_ablation.json](evals/results/rbac_ablation.json), with per-query detail. The golden runs used `GUARDRAILS_MODE=noop`, since guardrails don't change answer content and the safeguard model's 3 requests/minute limit would throttle the run.

On the Groq run, end-to-end latency (retrieval plus answer, no guardrail call) was 1.55 s mean, 1.37 s median and 3.4 s max, with about 970 input and 130 output tokens per answer. Groq's free tier makes that $0; `npm run cost-report` averages `estimated_usd` from `cost_events` for billed providers (Bedrock, OpenAI).

### Voice stacks: LiveKit vs ElevenLabs

Run on 2026-12-15 with `npm run voice-benchmark`: 10 golden questions (all three roles), each in a fresh session, alternating stacks question by question. Both stacks call the same pipeline (Groq `gpt-oss-20b` answers, `GUARDRAILS_MODE=safeguard`). Full per-turn data: [evals/results/voice_benchmark.json](evals/results/voice_benchmark.json).

| | LiveKit + Deepgram nova-3 + Cartesia sonic-3 | ElevenLabs Agents (flash v2, custom LLM) |
|---|---|---|
| Turns completed | 10/10 | 10/10 |
| Answer contains the expected fact | 10/10 | 10/10 |
| Transcript word error rate, mean | 5.4% (9 transcripts) | 4.1% |
| End of speech → first agent audio, median | 3.88 s | **3.34 s** |
| End of speech → first agent audio, p90 | 4.18 s | **3.94 s** |
| RBAC pipeline (guardrail, retrieval, answer), median | 1.58 s | 1.81 s |
| Voice-stack overhead (first audio minus pipeline), median | 2.35 s | **1.59 s** |

- **ElevenLabs reached first audio about 0.5 s sooner** (faster on 8 of 10 questions), entirely in voice-stack overhead: pipeline times are similar because both hit the same backend. Much of LiveKit's gap is likely the 1.2 s end-of-turn delay (`endpointing.minDelay`) set in the worker to stop questions being split into two turns. ElevenLabs wins despite its calls crossing an ngrok tunnel to a local API.
- **Transcription is effectively tied.** The scored differences are "travelling"/"traveling" (both stacks), "work days"/"workdays" (LiveKit only), and "MYR" heard as "mire" (LiveKit) or "mīr" (ElevenLabs, scored as two errors because the accent is stripped). The harness missed LiveKit's transcript for one question the agent answered correctly, so its mean covers 9 transcripts.
- **ElevenLabs called the custom LLM twice for one question** (`pipelineCalls: 2` on the CapEx question); only one answer was spoken, but the pipeline ran, and was metered, twice.
- A run the day before scored 9/10 on both stacks: answer-side PII masking replaced the policy's own security contact address with `{EMAIL}`. Masking now keeps contact details quoted verbatim from the chunks the caller's role retrieved, and still masks anything else.
- An earlier LiveKit-only run lost 2 of 10 turns to Deepgram stalls (empty transcript, socket stopped answering pings). That has not recurred in two later runs, but 10 turns per stack can't establish reliability for either platform.

Limits: one synthetic voice (macOS `say`, Samantha), which flatters speech-to-text; one location; 10 turns per stack. LiveKit audio is timed after WebRTC's jitter buffer and ElevenLabs audio on WebSocket arrival, which favours ElevenLabs by up to about 100 ms. Cost per minute was not measured.

These are small, fixed test sets: treat them as regression gates for this corpus, not as general accuracy claims.

Avoid: OpenSearch Serverless, NAT Gateway, Provisioned Throughput, LLM-judge on every PR.

## Voice (English)

1. Configure `LIVEKIT_*`, `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY` in `.env`.  
2. Start the API (`npm run dev`), the worker (`npm run voice-agent` — defaults to LiveKit `dev`), and the UI (`npm run dev:web`).  
3. Open the **Voice** tab ([/voice.html](http://localhost:5173/voice.html)), pick a role, then **Start call**. The call panel shows live audio levels for you and the agent, the agent's state (listening, looking it up, speaking) and a timestamped transcript. Headphones avoid speaker echo being transcribed.  
4. `POST /v1/livekit/token` (JWT + same-origin CSRF) mints a room token with roles in participant metadata only; the worker’s `llmNode` calls the same RBAC chat pipeline as `/v1/chat`.  
5. Smoke without joining a room: `npm run voice-agent -- --smoke`.

### ElevenLabs Agents (second voice stack)

The Voice tab can also run the call through [ElevenLabs Agents](https://elevenlabs.io/docs/agents-platform/overview): ElevenLabs handles speech-to-text, turn-taking and the voice, and calls this API as a **custom LLM**, so answers still come from the same RBAC pipeline.

1. Set `ELEVENLABS_API_KEY` and a random `ELEVENLABS_LLM_SECRET` (32+ characters) in `.env`.
2. Expose the API: `ngrok http 3001`.
3. `npm run elevenlabs:setup -- https://<tunnel>.ngrok.app` creates the agent (or updates `ELEVENLABS_AGENT_ID`); add the printed id to `.env` and restart the API.
4. In the Voice tab pick **ElevenLabs**, a role, then **Start call**.

How roles stay server-side when a third party sits in the middle:

- `POST /v1/elevenlabs/session` (JWT + same-origin check) issues an opaque 256-bit ticket that maps to the caller's JWT roles in server memory (30 min), plus a 15-minute signed WebSocket URL. The ElevenLabs API key never reaches the browser.
- The browser passes only the ticket, as `custom_llm_extra_body`. ElevenLabs forwards that field verbatim, so it is client-controlled: the server reads `aegis_ticket` from it and nothing else. A forged `roles` field is ignored (covered by `tests/integration/elevenlabs.test.ts`).
- `POST /v1/elevenlabs/llm` accepts only ElevenLabs' Bearer secret (constant-time compare). It is server-to-server, so it has no Origin check.
- The agent is created with the backup-LLM cascade **disabled**. Otherwise a slow answer could fall back to an ElevenLabs-hosted model that has no RBAC retrieval.
- The agent requires signed URLs (`enable_auth`), so it can't be started with just its public id.

Tickets live in one API process's memory; several API instances would need a shared store.

`npm run voice-benchmark` plays the same 10 golden questions (synthesized with macOS `say`) into both stacks, with a fresh session per question. It records the transcript's word error rate, whether the answer contains the expected fact, time from end of speech to the first agent audio, and the pipeline time from `cost_events`. Output goes to `evals/results/voice_benchmark.json`.

## Roadmap

1. Phase 1 — RBAC retrieval + paper (**done**)  
2. Phase 2 — Cited answers (**done**)  
3. Phase 3 — Guardrails Terraform (**done**)  
4. Phase 4 — Metering (**done**)  
5. Phase 5 — English voice: LiveKit, plus ElevenLabs Agents as a custom-LLM stack, with a measured comparison (**done**)  
6. Phase 6 — Bahasa Melayu (future)

## Docs

| Doc | Purpose |
|-----|---------|
| [docs/architecture.md](docs/architecture.md) | System flow |
| [docs/learning/LEARNING.md](docs/learning/LEARNING.md) | Concept-first study path |
| [docs/threat-model.md](docs/threat-model.md) | Threats |
| [docs/compliance.md](docs/compliance.md) | PDPA notes |
| [docs/guardrails.md](docs/guardrails.md) | Terraform apply |
| [docs/demo-script.md](docs/demo-script.md) | 2-min video script |

## License

MIT — see [LICENSE](LICENSE).
