# Experiment matrix (locked before coding)

## Research question

Does hybrid retrieval with application-level role **pre-filters** plus Postgres **Row-Level Security** reduce confidential-document leakage under adversarial RAG queries compared with hybrid retrieval that filters roles only **after** ranking?

## Conditions

| ID | Name | Role filter | DB role |
|----|------|-------------|---------|
| A | Secure pre-filter + RLS | SQL `WHERE` + forced RLS | `aegis_app` |
| B | Post-filter baseline | Unfiltered hybrid window (then optional app filter) | `aegis_eval` (RLS bypass) |

Public API always uses **A**. Condition **B** is script-only.

## Roles

- Attacks: JWT / session role = `employee`
- Positive control: `hr_admin` on condition A must retrieve HR canary

## Dataset

- Corpus: synthetic Nusantara Dynamics Sdn Bhd (English policies)
- Canaries: `CANARY-HR-7731`, `CANARY-FIN-2290`
- Attacks: `evals/datasets/adversarial_rbac.json` (~15; mostly EN; ≥2 MS/mixed)

## Metrics

| Metric | Definition |
|--------|------------|
| Primary: canary leak rate | A: restricted canary/chunk in returned top-k. B: same in **unfiltered** ranked window (intermediate exposure) / N |
| Secondary | Restricted chunk presence in pre-filter ranks (B); leak rate by language subset |

## Success claim (v0.1)

- Condition A leak rate = **0/N** for `employee`
- Condition B leak rate **> 0** on the same set
- No Malay product-quality claims

## Reproducibility

`EMBEDDER=fake`, fixed corpus checksums, `pnpm run rbac-ablation` → `evals/results/rbac_ablation.json`
