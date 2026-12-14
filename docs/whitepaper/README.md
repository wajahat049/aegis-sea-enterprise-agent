# Working paper — usage for master's applications

## Cite

Wajahat. (2026). *Pre-filter and Row-Level Security for Role-Aware RAG: A Canary-Based Leakage Study* (Working Paper v0.1). AegisSEA. https://github.com/…/aegis-sea-enterprise-agent

(Update the GitHub URL when published.)

## CV bullet

- Built a reproducible RBAC-RAG retrieval stack (pgvector + Postgres RLS) with deterministic canary leak tests; measured **0/N** unauthorized leaks on the secure path vs **>0** on a post-filter baseline (working paper v0.1).

## Personal-statement paragraph (~120 words)

Enterprise retrieval-augmented generation often fails open: documents are ranked first and role checks applied too late, allowing confidential HR or finance text into model context. In AegisSEA I study whether hybrid search with role pre-filters and Postgres Row-Level Security reduces canary leakage under adversarial queries compared with post-retrieval filtering. Using a synthetic Malaysian company corpus and a fixed attack set (including Bahasa Melayu prompts against an English-first system), I report a deterministic leak rate suitable for continuous integration. This pilot prepares me for graduate work in AI security and applied information retrieval, with a planned extension on cross-lingual attack robustness under Singapore and Malaysia privacy constraints.

## Relationship to the product

This paper studies **Phase-1 retrieval leakage** (pre-filter+RLS vs post-filter ranking). The runnable chat UI, Bedrock answers, Guardrails, and voice hooks are the **accompanying product artefact** for scholarships — they reuse the same secure retrieval path but are not required to interpret the v0.1 tables.

## Files

| File | Purpose |
|------|---------|
| [experiment-matrix.md](experiment-matrix.md) | Locked conditions and metrics |
| [working-paper-v0.1.md](working-paper-v0.1.md) | Full draft |
| [references.bib](references.bib) | BibTeX stubs |

Export `working-paper-v0.1.md` to PDF for application uploads. See also [docs/demo-script.md](../demo-script.md).
