# Architecture

## Current scope (Phases 1–5 product)

Authenticate → input guardrail → understand query → hybrid RBAC search under RLS → cited answer (Bedrock or fake) → citation-ID filter → output guardrail → cost event. Web UI calls `POST /v1/chat`. Voice uses the same `runChatPipeline` with roles from LiveKit participant metadata.

```mermaid
flowchart TB
  subgraph clients [Clients]
    web[Web_or_curl]
  end
  subgraph apiLayer [API]
    post["POST /v1/retrieve"]
    auth[jose_JWT_verify]
    zodBody[Zod_body_no_roles]
  end
  subgraph pipeline [Pipeline]
    uq[understandQuery]
    hybrid[hybridSearch_RRF]
    withRoles[withRoles_SET_LOCAL]
  end
  subgraph data [Postgres]
    rls[Forced_RLS]
    chunks[chunks_pgvector_FTS]
  end
  web --> post --> auth --> zodBody --> uq --> withRoles --> hybrid
  hybrid --> rls --> chunks
```

## Ablation path (research only)

`scripts/run-rbac-ablation.ts` compares:

- **Condition A:** `hybridSearch` + `WHERE` + RLS (`aegis_app`)
- **Condition B:** `postFilterSearch` ranks without role predicate under `aegis_eval`, then filters in application code

Condition B is never exposed on the public API.

## Voice path (Phase 5)

```mermaid
flowchart LR
  mic[Browser_mic] --> lk[LiveKit_room]
  lk --> stt[Deepgram_STT]
  stt --> rag[handleVoiceTurn_runChatPipeline]
  rag --> tts[Cartesia_TTS]
  tts --> lk
```

Worker: `npm run voice-agent` (`src/voice/worker.ts`). UI: `/voice.html`. Token: `POST /v1/livekit/token` (auth + same-origin CSRF).

## Phase 6+ (designed, not built)

| Concern | Design |
|---------|--------|
| Query understanding | Detect `en`/`ms`, rewrite to English for keyword search |
| Streaming guardrails | Per-sentence checks before TTS; full grounding audit after turn |
| Audit log | Tokens, guardrail decisions, role, latency → Postgres |

## Trust boundaries

1. **JWT issuer** — only source of roles for the API.
2. **Postgres RLS** — last line of defense for chunk reads.
3. **`aegis_eval`** — privileged; local/CI ablation scripts only; not deployed as the API DB user.
