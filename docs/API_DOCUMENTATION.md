# Qless — REST API Documentation (Day 1 + Day 2 Implemented Endpoints)

All endpoints return JSON. Protected endpoints require a valid `HttpOnly` session cookie (`qless_session`) or `Authorization: Bearer <token>`. Error responses use `{ "error": { "code", "message", "details?" } }`.

## Health & Authentication (Day 1)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Server & PostgreSQL connectivity status (`200` ok or `503` degraded). |
| `POST` | `/api/v1/auth/login` | Public | Verify email/password (`bcryptjs`) and set `HttpOnly` JWT cookie. |
| `POST` | `/api/v1/auth/logout` | Public | Clear session cookie (`204`). |
| `GET` | `/api/v1/auth/me` | Staff | Return authenticated staff user profile (never includes `passwordHash`). |

## Clinics, Departments, Doctors & Staff (Day 1)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/clinics/:clinicId` | Staff (own clinic) | Read clinic profile and policies (`403` cross-clinic). |
| `PATCH` | `/api/v1/clinics/:clinicId` | `admin` (own clinic) | Update clinic settings. |
| `GET` | `/api/v1/departments` | Staff (own clinic) | List departments scoped to session clinic. |
| `POST` | `/api/v1/departments` | `admin` | Create department in session clinic. |
| `PATCH` | `/api/v1/departments/:id` | `admin` | Update department in session clinic (`404` cross-clinic). |
| `GET` | `/api/v1/doctors` | Staff (own clinic) | List doctors with clinic-specific operational settings. |
| `GET` | `/api/v1/doctors/:id` | Staff (own clinic) | Read doctor settings for session clinic (`404` cross-clinic). |
| `POST` | `/api/v1/doctors` | `admin` | Create doctor + associate with session clinic. |
| `POST` | `/api/v1/doctors/associations` | `admin` | Link existing doctor to session clinic with independent settings. |
| `PATCH` | `/api/v1/doctors/:id/settings` | `admin` | Update doctor's clinic-specific duration, room, fee label, or status. |
| `GET` | `/api/v1/staff` | `admin` (own clinic) | List staff users (`passwordHash` omitted). |
| `POST` | `/api/v1/staff` | `admin` | Create staff account in session clinic. |
| `PATCH` | `/api/v1/staff/:id` | `admin` | Update staff user (blocks self-deactivation). |

## Daily Queues & Walk-In Operations (Day 2)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/queues` | Staff (doctor own only) | List queues for clinic; optional `?date=YYYY-MM-DD&doctorId=...`. |
| `POST` | `/api/v1/queues` | `admin`, `receptionist` | Open (or fetch existing) daily queue for doctor + clinic local date. |
| `GET` | `/api/v1/queues/:queueId` | Staff (doctor own only) | Authoritative snapshot: active entry, eligible waiting, pending confirmation, ended entries, overdue alerts, deterministic estimates. |
| `PATCH` | `/api/v1/queues/:queueId/status` | `admin`, `receptionist` | Set queue status (`open`, `paused`, `closed`). |
| `PATCH` | `/api/v1/queues/:queueId/doctor-availability` | Staff (doctor own only) | Toggle doctor availability (`true` / `false`) with optional reason. |
| `POST` | `/api/v1/queues/:queueId/walk-ins` | `admin`, `receptionist` | Register walk-in patient with transactional token allocation & optional `idempotencyKey`. Returns one-time `patientAccessToken` and `statusPath`. |
| `POST` | `/api/v1/queues/:queueId/call-next` | Staff (doctor own only) | Call next eligible waiting patient (`FOR UPDATE SKIP LOCKED`). Rejects if doctor unavailable or another patient is active. |
| `GET` | `/api/v1/queues/:queueId/events` | Staff (doctor own only) | Append-only operational & audit history for queue. |

## Queue Entries, Confirmations, Consultations & Audit (Day 2)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/queue-entries/:entryId/confirm-arrival` | `admin`, `receptionist` | Separately confirm physical arrival; promotes to `eligible` if payment satisfied. |
| `POST` | `/api/v1/queue-entries/:entryId/confirm-payment` | `admin`, `receptionist` | Separately record reception fee confirmation in `payment_confirmations` (not a payment gateway). |
| `POST` | `/api/v1/queue-entries/:entryId/start-consultation` | Staff (doctor own only) | Transition `called → in_consultation` using server timestamp. |
| `POST` | `/api/v1/queue-entries/:entryId/complete-consultation` | Staff (doctor own only) | Transition `in_consultation → completed`. Never auto-completed. |
| `POST` | `/api/v1/queue-entries/:entryId/cancel` | `admin`, `receptionist` | Cancel waiting/called/in-consultation entry with optional reason. |
| `POST` | `/api/v1/queue-entries/:entryId/no-show` | `admin`, `receptionist` | Mark waiting/called entry as `no_show`. |
| `POST` | `/api/v1/queue-entries/:entryId/override` | `admin`, `receptionist` | Override `priorityOrder` or `consultationStatus` with **mandatory `reason`**. Flags `isMlReliable = false`. |
| `POST` | `/api/v1/queue-entries/:entryId/correct-timestamp` | `admin`, `receptionist` | Correct `eligibleAt`, `calledAt`, `consultationStartedAt`, or `consultationCompletedAt` with **mandatory `reason`**. Original value is preserved in `queue_events.previous_state` and `isMlReliable` becomes `false`. |
| `GET` | `/api/v1/queue-entries/:entryId/events` | Staff (doctor own only) | Append-only audit events for a single token. |

## Public QR Self-Registration & Patient Status (Day 2, Rate-Limited)

| Method | Path | Limit | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/public/clinics/:clinicSlug` | 60/min/IP | Safe clinic profile and open doctors for today (zero patient names/phones). |
| `POST` | `/api/v1/public/clinics/:clinicSlug/qr-register` | 15/min/IP | In-clinic QR walk-in self-registration. Returns unique token + one-time high-entropy `patientAccessToken`. Supports `idempotencyKey`. |
| `GET` | `/api/v1/public/patient-status/:accessToken` | 60/min/IP | SHA-256 hash lookup returning **only** that token's status, eligible count ahead, and deterministic wait estimate. Never exposes patient phone or sequential DB IDs. |

*Deferred to Day 3–4:* Remote joining, waiting-room display endpoints, Socket.IO events, and ML prediction endpoints.
