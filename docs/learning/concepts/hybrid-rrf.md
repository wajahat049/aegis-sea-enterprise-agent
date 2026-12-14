# Hybrid Search and Reciprocal Rank Fusion (RRF)

## Definition

**Hybrid search** runs dense and sparse retrieval, then merges results. **RRF** scores each document as `Σ 1/(k + rank_i)` across lists (common `k = 60`), so you need ranks, not calibrated scores.

## Why it matters

Cosine distance and `ts_rank` are not on the same scale. RRF is a simple, robust fuse used widely in production RAG.

## Failure mode

Fusing raw scores without normalization. Applying role filters only after fusion in a way that still logs or exposes restricted ranks (see pre-vs-post-filter).

## How AegisSEA implements it

CTEs: dense top 40, keyword top 40 with `websearch_to_tsquery('simple', $q)`, RRF with `k = 60`, return top-k—**inside** role `WHERE` + RLS.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `src/retrieval/hybridSearch.ts`
