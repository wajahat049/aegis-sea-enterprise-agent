# Dense vs Sparse Retrieval

## Definition

**Dense retrieval** embeds queries and chunks as vectors and ranks by similarity (e.g. cosine). **Sparse / keyword retrieval** matches terms (Postgres full-text search / `tsvector`), strong on exact IDs, names, and policy codes.

## Why it matters

Vectors catch paraphrase (“time off” ≈ “annual leave”). Keywords catch exact phrases the embedder may underweight. Enterprise policy QA needs both.

## Failure mode

Calling Postgres `ts_rank` “BM25” in interviews (it is not true BM25 unless you use an extension like ParadeDB `pg_search`). Using `'english'` stemming when you plan multilingual content later.

## How AegisSEA implements it

`embedding vector(1024)` + HNSW for dense; generated `tsv` with `to_tsvector('simple', content)` for sparse. Hybrid fusion via RRF (see hybrid-rrf).

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `db/migrations/001_init.sql`
- `src/retrieval/hybridSearch.ts`
