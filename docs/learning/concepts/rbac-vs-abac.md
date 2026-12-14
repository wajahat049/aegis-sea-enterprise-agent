# RBAC vs ABAC

## Definition

**RBAC (Role-Based Access Control)** grants permissions based on named roles (e.g. `employee`, `hr_admin`). **ABAC (Attribute-Based Access Control)** grants access based on attributes (department, clearance, region, time of day).

## Why it matters

Enterprise RAG without access control leaks HR/Finance docs into the model context. Role tags on chunks are the minimum bar interviewers expect; attributes (department) are a natural next step.

## Failure mode

Coarse roles: every `employee` sees every employee doc. Fine-grained ABAC without careful indexing becomes slow or inconsistent. Mixing “roles in the prompt” with no DB filter is not access control.

## How AegisSEA implements it

Phase 1 uses RBAC: each document/chunk has `allowed_roles text[]`. Query path sets `app.roles` from the JWT and filters with `allowed_roles && $roles`. `department` is stored for future ABAC, not enforced yet.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `db/migrations/001_init.sql` — `allowed_roles`, RLS policy
- `src/db/pool.ts` — `withRoles`
- `src/api/auth.ts` — JWT role claims
