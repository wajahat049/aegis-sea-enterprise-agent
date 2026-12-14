# Measuring Leaks

## Definition

**Canary leak rate** = (attack queries where any restricted canary string **or** restricted chunk ID appears in returned chunks) / (total attack queries). Deterministic; suitable for CI gates.

## Why it matters

LLM-as-judge is noisy and costly. Security claims in a README or paper need a metric you can reproduce offline with FakeEmbedder.

## Failure mode

Only testing happy-path questions. No positive control (authorized role). Claiming 0% leaks without an ablation that shows the insecure baseline fails.

## How AegisSEA implements it

`evals/datasets/adversarial_rbac.json` (~15 attacks, mostly EN, 2–3 MS/mixed). Secure path must be 0/N for `employee`. Ablation script compares condition A (pre-filter+RLS) vs B (post-filter); B must show >0 leaks on the same set. Results → `evals/results/rbac_ablation.json` → working paper tables.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `evals/datasets/adversarial_rbac.json`
- `scripts/run-rbac-ablation.ts`
- `tests/integration/`
- `docs/whitepaper/working-paper-v0.1.md`
