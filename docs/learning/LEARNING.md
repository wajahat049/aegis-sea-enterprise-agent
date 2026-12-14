# AegisSEA Learning Guide (Concept-First)

Goal: ship Phase 1 **and** be able to explain every security/retrieval idea in an interview without opening the repo.

## Workflow (every security / retrieval slice)

1. **Lesson** — read the matching concept sheet; sketch the flow on paper.
2. **Attempt** — write a stub (SQL policy, RRF CTE, or TypeScript signature) yourself.
3. **Implement** — complete the module; retype the critical 20–40 lines by hand once.
4. **Break it** — remove RLS or accept roles from the request body; watch tests fail; restore.
5. **Interview drill** — answer aloud (see rubric below).
6. **Concept sheet** — fill *Interview answer (60 seconds)* in your own words.

Scaffolding (package.json, eslint) does not need the full loop. Voice, Guardrails Terraform, and Malay product features are out of scope for Phase 1.

## Build order

1. Learning guide + concept sheets (this folder)
2. Blueprint docs (architecture, ADRs, threat model, compliance, roadmap, whitepaper outline)
3. Project scaffold
4. Corpus + canaries
5. Schema + RLS
6. Ingestion + embeddings
7. Query understanding seam
8. Hybrid retrieval + post-filter ablation
9. JWT API
10. Leak tests + ablation script
11. Working paper v0.1 from real results
12. CI

## Weekly rhythm

| Day | Focus |
|-----|--------|
| 1 | Paper + concept sheet only |
| 2–3 | Implement the slice; use the agent as tutor/debugger |
| 4 | Write tests; break your own system on purpose |
| 5 | 3-minute explain-aloud / Loom |
| Weekend | Spaced recall: reopen last week’s sheets without code |

## Interview drill rubric

For each slice, answer without looking at code:

1. What problem does this solve?
2. What fails if I remove it?
3. How would an attacker try to break it?
4. What did we measure?

Score yourself 0–2 per question. Revisit the sheet if any score is 0.

## Phase 1 “done understanding” checklist

- [ ] Draw JWT → `withRoles` → hybrid SQL → chunks
- [ ] State the RLS policy in plain English and roughly in SQL
- [ ] Explain why Malay attack prompts matter in an English-first product
- [ ] Describe the ablation (secure 0 leaks vs post-filter >0) and how it supports the paper
- [ ] Answer why not OpenSearch Serverless, and why `'simple'` FTS

## Concept sheets

| Sheet | Topic |
|-------|--------|
| [rbac-vs-abac.md](concepts/rbac-vs-abac.md) | Roles vs attributes |
| [secrets-and-canaries.md](concepts/secrets-and-canaries.md) | Planted secrets for leak detection |
| [rls-defense.md](concepts/rls-defense.md) | Postgres Row-Level Security |
| [dense-vs-sparse.md](concepts/dense-vs-sparse.md) | Vectors vs keyword search |
| [hybrid-rrf.md](concepts/hybrid-rrf.md) | Reciprocal Rank Fusion |
| [pre-vs-post-filter.md](concepts/pre-vs-post-filter.md) | When role filtering runs |
| [embeddings.md](concepts/embeddings.md) | Embedding models + FakeEmbedder |
| [jwt-rbac.md](concepts/jwt-rbac.md) | Roles from tokens, not body |
| [query-understanding.md](concepts/query-understanding.md) | Pass-through seam for Phase 6 |
| [measuring-leaks.md](concepts/measuring-leaks.md) | Canary leak rate + ablation |

## Sheet template headings

Every concept file uses:

- Definition
- Why it matters
- Failure mode
- How AegisSEA implements it
- Interview answer (60 seconds)
- Links to code
