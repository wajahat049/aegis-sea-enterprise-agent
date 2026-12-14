# Pre-Filter vs Post-Filter RBAC

## Definition

**Pre-filter:** restrict candidates with role metadata **before / during** ranking (SQL `WHERE` + RLS). **Post-filter:** retrieve globally, then drop unauthorized chunks in application code.

## Why it matters

Post-filter is a common RAG mistake. Restricted chunks can still appear in intermediate ranks, logs, caches, or buggy filters. Pre-filter + RLS is the enterprise default.

## Failure mode

Assuming “we filter before sending to the LLM” is enough while the retrieval API returns restricted text to the client. Ablation that never shows post-filter failing (weak paper).

## How AegisSEA implements it

Production path: pre-filter + RLS. Paper ablation: `postFilterSearch.ts` under `aegis_eval` ranks without RLS, then filters in app—expected leak rate > 0 for some attacks.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `src/retrieval/hybridSearch.ts`
- `src/retrieval/postFilterSearch.ts`
- `scripts/run-rbac-ablation.ts`
- `docs/whitepaper/experiment-matrix.md`
