# Secrets and Canaries

## Definition

A **canary** is a unique, planted secret string inside restricted documents (e.g. `CANARY-HR-7731`). If it appears in a retrieval result for an unauthorized role, you have proven a leak—deterministically, without an LLM judge.

## Why it matters

“0% RBAC leak rate” is only credible if the metric is objective. Canaries + restricted chunk IDs give a pass/fail signal suitable for CI and for a research paper.

## Failure mode

Reusing common phrases as canaries (false positives). Only checking the final answer and not retrieved chunks (misses context leaks). Forgetting positive controls (authorized role must still find the canary).

## How AegisSEA implements it

Restricted corpus docs embed `CANARY-HR-7731` and `CANARY-FIN-2290`. Eval suite asserts employee results never contain them; `hr_admin` / `finance_mgr` positive controls must find theirs.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `corpus/` — restricted policies with canaries
- `evals/datasets/adversarial_rbac.json`
- `tests/integration/` — canary assertions
