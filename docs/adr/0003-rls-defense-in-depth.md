# ADR 0003: RLS defense-in-depth

## Status

Accepted

## Context

RBAC-RAG that only filters in application SQL fails open when a new query path forgets the predicate. Enterprise reviewers ask what happens on `SELECT *`.

## Decision

1. Application always uses `WHERE allowed_roles && $roles` inside hybrid search.
2. Database role `aegis_app` has **FORCE ROW LEVEL SECURITY** with a policy on `chunks` (and `documents` as needed) using `current_setting('app.roles')`.
3. Each request wraps work in `withRoles()` → `SET LOCAL app.roles`.
4. Ingestion uses `aegis_ingest`. Ablation uses `aegis_eval` (bypass) only in scripts.

## Consequences

- Defense-in-depth; integration test proves raw SELECT as employee sees no restricted rows.
- Slightly more ops complexity (multiple DB roles, password in env).
