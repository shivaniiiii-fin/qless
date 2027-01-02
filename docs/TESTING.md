# Qless — Testing Guide (Day 2)

## Running Tests

```bash
# Typecheck server and client
npm run typecheck

# Backend unit & integration tests (Vitest + Supertest)
npm run test --workspace=server

# Frontend component tests (Vitest + React Testing Library)
npm run test --workspace=client

# Production builds
npm run build
```

## What Is Covered

### Backend (`server/tests/`)
- `password.test.ts` — `bcryptjs` hashing, salting, minimum length validation.
- `database.test.ts` — `DATABASE_URL` validation (rejects MongoDB URIs), production secret checks, unconfigured DB behavior, idempotent migration runner (mocked `DbClient`).
- `health.test.ts` — `200 ok`, `503 degraded`, `404` JSON fallback.
- `auth.test.ts` — `HttpOnly` cookie login/me/logout, generic `401` errors, Zod validation, malformed JSON.
- `rbac-isolation.test.ts` — cross-clinic `403`/`404` isolation, role restrictions, independent per-clinic doctor settings, cross-clinic department link rejection.
- `queue-state.test.ts` — high-entropy token generation & SHA-256 hashing, valid/invalid consultation transitions, separate arrival/payment eligibility derivation, priority ordering, deterministic wait estimation with elapsed consultation time.
- `queues-api.test.ts` — daily queue opening & idempotency, concurrent walk-in token uniqueness, idempotency replay without burning tokens, clinic/doctor scoping, separate payment confirmation, QR self-registration & rate limiting, patient access token privacy, invalid transitions, doctor unavailable blocking, cancel/no-show, mandatory override/correction reasons with preserved audit values and `isMlReliable = false`.
- `queues-pg-transaction.test.ts` — verifies the PostgreSQL repository issues `FOR UPDATE` row locks, checks `idempotency_key` before incrementing `last_token_number`, rolls back cleanly on insert failure, and uses `FOR UPDATE SKIP LOCKED` for `call-next`.

### Frontend (`client/tests/`)
- `App.test.tsx` — health status rendering, sign-in form, backend-unavailable fallback.
- `Day2Views.test.tsx` — patient token status with deterministic estimate disclaimer, error handling for invalid tokens, receptionist dashboard with separate payment confirmation and walk-in form, doctor console with call-next action.

## Mocked vs. Live Database Verification

At the end of Day 2, **no local `.env` or `DATABASE_URL` has been configured yet**, so:
- All API integration tests ran against faithful in-memory implementations of the repository interfaces.
- Migration and PostgreSQL transaction tests used a mocked `DbClient` verifying SQL lock/order/rollback behavior.
- **Pending manual verification:** Once `DATABASE_URL` is entered in `.env`, run `npm run migrate` against a live PostgreSQL 13+ instance to apply and verify `001_initial_schema.sql` and `002_daily_queues_and_entries.sql`.
