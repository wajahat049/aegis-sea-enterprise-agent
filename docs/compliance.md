# Compliance notes (PDPA Singapore & Malaysia)

This is **engineering motivation**, not legal advice.

## Why it appears in AegisSEA

Enterprise knowledge agents in Singapore and Malaysia process internal documents that may include personal data. Access control, auditability, and data residency are recurring RFPs and interview topics.

## Mapping (design intent)

| Concern | AegisSEA approach |
|---------|-------------------|
| Access limitation | RBAC on chunks + RLS |
| Accountability | Ablation scripts, CI leak gate, future audit log (Phase 4) |
| Purpose limitation | Denied topics via Bedrock Guardrails (Phase 3) |
| Data residency | Prefer `ap-southeast-1` (Singapore) / `ap-southeast-5` (Malaysia) for Bedrock and DB |
| Minimization | Synthetic corpus for the public repo; no real NRIC/MyKad |

## Malaysia PDPA (2024 amendment) — awareness

Strengthened accountability and cross-border transfer expectations. Document where embeddings and LLM calls run if you demo to Malaysian employers/universities.

## Verify before production claims

| Item | Status |
|------|--------|
| Cohere Rerank on Bedrock in `ap-southeast-1` / `ap-southeast-5` | **Verify** before Phase 2 rerank |
| Bedrock Guardrails Malay coverage | Phase 6 pre-work |
| Cartesia Malay voices / STT `ms-MY` | Phase 6 pre-work |
| Cross-region inference enabled or not | Document explicitly when using Bedrock |

## Retention

Phase 1 stores queries only if you enable API logging locally. Prefer redacting query text in shared demos.
