# Postgres Row-Level Security (RLS)

## Definition

**RLS** lets Postgres hide or show rows based on a policy evaluated for the current database role / session settings. Even a `SELECT * FROM chunks` without a `WHERE` returns only allowed rows when RLS is forced.

## Why it matters

Application `WHERE allowed_roles && $roles` is necessary but fragile—one missed filter in a new query leaks data. RLS is defense-in-depth: the database refuses unauthorized rows.

## Failure mode

Connecting as a table owner (bypasses RLS unless `FORCE ROW LEVEL SECURITY`). Forgetting `SET LOCAL app.roles` in the transaction. Using a superuser in production.

## How AegisSEA implements it

App connects as `aegis_app` with forced RLS. Each request runs inside `withRoles()`: `BEGIN; SET LOCAL app.roles = '...'; …; COMMIT`. Policy: `allowed_roles && string_to_array(current_setting('app.roles', true), ',')`. Eval role `aegis_eval` is for ablation only.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `db/migrations/001_init.sql`
- `src/db/pool.ts`
