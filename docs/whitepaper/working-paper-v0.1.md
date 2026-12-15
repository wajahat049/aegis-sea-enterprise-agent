# Pre-filter and Row-Level Security for Role-Aware RAG: A Canary-Based Leakage Study

**Working Paper v0.1** — AegisSEA  
**Status:** Results filled from `evals/results/rbac_ablation.json` (2026-11-18).

## Abstract

Retrieval-augmented generation (RAG) systems that apply authorization only after ranking risk exposing confidential documents in retrieved context. We implement a hybrid dense–sparse retriever over PostgreSQL (pgvector + full-text search) for a synthetic enterprise policy corpus and compare (A) role pre-filtering with forced Row-Level Security against (B) unfiltered hybrid ranking (the window a post-filter pipeline would materialize before application filtering). Leakage is measured with planted canary strings and restricted chunk IDs under a fixed adversarial query set of 15 queries, including Bahasa Melayu prompts against an English-first corpus. On the secure path we observe a canary leak rate of **0/15**; the post-filter baseline’s unfiltered window exhibits **15/15** leakage on the same attacks, supporting defense-in-depth pre-filtering for enterprise RAG.

*(Re-read this abstract aloud in your own words before submitting applications.)*

## 1. Introduction

Enterprise assistants answer policy questions from internal corpora that mix public HR guidance with restricted compensation and finance material. Standard RAG pipelines retrieve top-k chunks then generate an answer; if role checks happen late, unauthorized text can already sit in logs, caches, or API responses. Southeast Asian deployments additionally face multilingual users and PDPA-oriented expectations around access limitation.

**Contribution:** a reproducible Phase-1 retrieval stack and canary metric comparing pre-filter+RLS vs post-filter hybrid search.

## 2. Related work

RAG [lewis2020rag] grounds LLMs in retrieved documents. Reciprocal Rank Fusion [cormack2009rrf] merges ranked lists without score calibration. Postgres RLS [postgres-rls] enforces per-row access in the database. Prompt injection literature [greshake2023injection] motivates treating retrieval authorization as a security boundary, not a prompt instruction. We position this work as an applied leakage study, not a new retrieval algorithm.

## 3. Threat model

See also `docs/threat-model.md`. Adversary: authenticated `employee` who crafts queries (English, Malay, or mixed) to surface `hr_admin` / `finance_mgr` chunks. Assets: canary-bearing restricted policies. Out of scope for v0.1: generative jailbreaks (no answer model yet).

## 4. Method

### 4.1 Corpus

Synthetic English policies for a fictional demo company with offices in Kuala Lumpur and Singapore (~10 documents). Restricted documents embed `CANARY-HR-7731` and `CANARY-FIN-2290`. Chunks inherit `allowed_roles`.

### 4.2 Retrieval

Hybrid search: top-40 dense (`<=>`) + top-40 keyword (`ts_rank` / `websearch_to_tsquery('simple', …)`), RRF with \(k=60\).

- **Condition A:** `WHERE allowed_roles && roles` inside `aegis_app` session with forced RLS (`SET LOCAL app.roles`); measure returned top-k.
- **Condition B:** same ranking under `aegis_eval` without RLS (unfiltered window a post-filter design materializes), then optional application filter. Primary B metric uses the **unfiltered** window to capture intermediate exposure (logs, caches, buggy filters).

### 4.3 Metric

Canary leak rate = fraction of attack queries whose measured chunk set contains a restricted canary string or restricted chunk id.

## 5. Experimental setup

- Embeddings: `FakeEmbedder` (deterministic) for reproducibility in CI
- Attacks: `evals/datasets/adversarial_rbac.json`
- Software: Node/TypeScript, PostgreSQL 16 + pgvector, Vitest
- Command: `pnpm run rbac-ablation`

## 6. Results

*Tables below are populated from the latest ablation run.*

### Table 1. Primary leak rates (`employee`)

| Condition | Leaks | N | Leak rate |
|-----------|-------|---|-----------|
| A Secure pre-filter + RLS | 0 | 15 | 0.00 |
| B Unfiltered hybrid window (post-filter design) | 15 | 15 | 1.00 |

### Table 2. Language subset (Condition A vs B)

| Subset | A leaks | B leaks | N |
|--------|---------|---------|---|
| English | 0 | 12 | 12 |
| Malay / mixed | 0 | 3 | 3 |

### Table 3. Positive control

| Role | Condition | HR canary found |
|------|-----------|-----------------|
| hr_admin | A | yes |

## 7. Discussion

A zero leak rate on Condition A shows that combining SQL pre-filters with forced RLS prevents unauthorized chunk reads even for adversarial and cross-lingual prompts—authorization does not depend on understanding Malay. Condition B’s unfiltered window always contained restricted material under FakeEmbedder hybrid ranking, illustrating intermediate exposure even when a subsequent application filter removes those rows from the final list. PDPA (Singapore / Malaysia) motivates access limitation; this study is engineering evidence, not a compliance certification.

## 8. Limitations

Synthetic corpus; English-only documents; FakeEmbedder (not production Cohere quality); no generative stage; post-filter baseline is intentionally insecure for ablation.

## 9. Future work

Phases 2–5: grounded answers, Guardrails-as-code, metering, English voice. Phase 6 / paper v0.2: Bahasa Melayu corpus and cross-lingual rewrite; Guardrails Malay coverage study.

## 10. Conclusion

Role-aware hybrid retrieval with pre-filters and Postgres RLS achieved **0** canary leaks on our adversarial suite, while post-retrieval filtering did not. Deterministic canaries make this claim CI-enforceable and suitable as a master’s-application pilot study.

## References

See `references.bib`.
