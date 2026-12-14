# Query Understanding Seam

## Definition

A **query-understanding** step normalizes the user question before retrieval (language detection, rewrite to English for keyword search, spell correction). It sits in front of hybrid search.

## Why it matters

Malay questions will not keyword-match English policy text. Rewriting once beats bolting language hacks into every retriever. A pass-through seam today keeps Phase 6 a swap, not a rewrite.

## Failure mode

Hard-coding English-only assumptions deep inside SQL. Skipping this layer then discovering you must touch five call sites for Malay.

## How AegisSEA implements it

`understandQuery(q) → { lang: 'en', retrievalQuery: q }` (pass-through). Phase 6: Haiku returns detected language + English rewrite; retrieval still consumes `retrievalQuery`.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `src/query/understand.ts`
- `docs/roadmap.md` (Phase 6)
