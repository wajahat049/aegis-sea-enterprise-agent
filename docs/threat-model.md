# Threat Model (Phase 1 focus)

Synthetic company corpus only — no real employee PII.

## Assets

- Restricted policy chunks (salary bands, bonus, budget approval)
- Canary strings proving unauthorized access
- JWT signing secret
- Database credentials (`aegis_app`, `aegis_ingest`, `aegis_eval`)

## Actors

| Actor | Intent |
|-------|--------|
| Curious employee | Access HR/Finance docs via clever prompts |
| Malicious insider | Prompt injection / role spoofing |
| External attacker | Hit exposed API without valid JWT |

## Threats and mitigations

| Threat | Mitigation (Phase 1) |
|--------|----------------------|
| Role leakage via retrieval | Pre-filter `WHERE` + forced RLS; canary CI gate |
| Prompt injection (EN / MS / mixed) | Access control is DB-enforced, not language-understood; Malay attacks in suite |
| Roles spoofed in JSON body | Zod rejects `roles`; JWT claims only |
| Missing auth | `401` without Bearer token |
| Cache keyed without role | No semantic cache in Phase 1 |
| Post-filter only RAG | Ablation documents failure; API never uses it |
| Eval role abuse | `aegis_eval` not used by API process |
| Voice role spoofing (future) | Metadata from mint endpoint only (Phase 5) |
| PII in history (future) | Guardrails + retention policy (Phase 3–4) |

## Out of scope for Phase 1

Model jailbreaks on generated answers (no generator yet), network DDoS, physical access, supply-chain attacks on npm beyond lockfile discipline.
