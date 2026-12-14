# ADR 0002: pgvector over OpenSearch Serverless

## Status

Accepted

## Context

AWS OpenSearch Serverless is a common Bedrock Knowledge Bases default but costs on the order of hundreds of USD per month even when idle — unsuitable for a portfolio demo.

## Decision

Use **PostgreSQL + pgvector** (Docker locally; Neon/Supabase acceptable for demo hosting). Hybrid retrieval = dense vectors + **Postgres full-text search** (`tsvector` / `ts_rank`), fused with RRF.

We deliberately call this **Postgres FTS**, not BM25. True BM25 via ParadeDB `pg_search` is a documented optional upgrade.

Text search config is **`'simple'`** (language-neutral) so Phase 6 Malay docs do not fight English stemming.

## Consequences

- Near-zero idle DB cost.
- Single store for relational metadata, RLS, and vectors.
- Keyword quality slightly weaker than dedicated BM25; mitigated by dense retrieval and later rerank (Phase 2+).
