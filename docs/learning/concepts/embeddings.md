# Embeddings

## Definition

An **embedding** maps text to a fixed-length vector so similar meanings are close in space. Models differ by dimension, language support, and whether they are symmetric (doc–doc) or asymmetric (query–doc).

## Why it matters

Retrieval quality starts with the embedding space. Switching models later means re-embedding the whole corpus and re-running evals.

## Failure mode

Using an English-only embedder then adding Malay without re-indexing. Calling Bedrock in CI (cost + flakiness). Mismatched dimensions vs the `vector(N)` column.

## How AegisSEA implements it

`Embedder` interface: `BedrockEmbedder` (Cohere Embed Multilingual v3, 1024-d) for real runs; `FakeEmbedder` (deterministic hash vectors) for CI. Chosen multilingual now so Phase 6 needs no re-embed.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `src/ingestion/embedder.ts`
- `scripts/ingest.ts`
