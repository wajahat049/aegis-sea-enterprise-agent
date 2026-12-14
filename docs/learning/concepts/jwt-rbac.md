# JWT and Role Extraction

## Definition

A **JWT** is a signed token carrying claims (subject, roles, expiry). The API verifies the signature and trusts claims—never roles supplied by the client in the JSON body.

## Why it matters

If the client can send `"roles": ["hr_admin"]` in the body, RBAC is theatre. Voice workers later must get roles from LiveKit participant metadata minted by the same trusted issuer.

## Failure mode

`GET` endpoints that mint credentials without CSRF/auth discipline. Accepting unverified tokens. Putting secrets in the JWT payload and treating them as confidential (payload is readable).

## How AegisSEA implements it

`POST /v1/retrieve` with `Authorization: Bearer …`. Roles from JWT only; Zod body schema rejects any `roles` field. Dev script mints HS256 tokens per role.

## Interview answer (60 seconds)

_Fill in your own words after the drill._

## Links to code

- `src/api/auth.ts`
- `src/api/server.ts`
- `scripts/dev-token.ts`
