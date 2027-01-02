# Qless — Security and Permissions (Day 1)

## Authentication Strategy

- Staff passwords are hashed with `bcryptjs` (cost factor `12` in runtime, lower only in isolated unit tests). Plaintext passwords and hashes are never returned in API responses.
- Successful login issues an `HS256` JWT with explicit `issuer`, `audience`, and expiration claims, stored inside an **`HttpOnly`, `SameSite=Lax`** cookie (`Secure` in production over HTTPS).
- The React frontend sends requests with `credentials: 'include'` and never stores auth tokens in `localStorage`.
- `Authorization: Bearer <token>` is also accepted for non-browser API clients and tests.
- Failed logins return the same generic error (`"Invalid email or password"`) for unknown emails, wrong passwords, and inactive accounts to prevent user enumeration.

## Role-Permission Matrix (Day 1 Endpoints)

| Route | Unauthenticated | Receptionist | Doctor | Admin | Cross-Clinic Request |
| --- | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/health` | Allow | Allow | Allow | Allow | N/A |
| `POST /api/v1/auth/login` | Allow | Allow | Allow | Allow | N/A |
| `POST /api/v1/auth/logout` | Allow | Allow | Allow | Allow | N/A |
| `GET /api/v1/auth/me` | 401 | Own record | Own record | Own record | Scoped to session |
| `GET /api/v1/clinics/:clinicId` | 401 | Own clinic | Own clinic | Own clinic | **403** |
| `PATCH /api/v1/clinics/:clinicId` | 401 | **403** | **403** | Own clinic | **403** |
| `GET /api/v1/departments` | 401 | Own clinic | Own clinic | Own clinic | Never leaked |
| `POST /api/v1/departments` | 401 | **403** | **403** | Own clinic | Forced to session |
| `PATCH /api/v1/departments/:id` | 401 | **403** | **403** | Own clinic | **404** |
| `GET /api/v1/doctors` | 401 | Own clinic | Own clinic | Own clinic | Never leaked |
| `GET /api/v1/doctors/:id` | 401 | Own clinic | Own clinic | Own clinic | **404** |
| `POST /api/v1/doctors` | 401 | **403** | **403** | Own clinic | Rejects foreign `departmentId` (400) |
| `POST /api/v1/doctors/associations` | 401 | **403** | **403** | Own clinic | Rejects foreign `departmentId` (400) |
| `PATCH /api/v1/doctors/:id/settings` | 401 | **403** | **403** | Own clinic | **404** |
| `GET /api/v1/staff` | 401 | **403** | **403** | Own clinic | Never leaked |
| `POST /api/v1/staff` | 401 | **403** | **403** | Own clinic | Forced to session |
| `PATCH /api/v1/staff/:id` | 401 | **403** | **403** | Own clinic | **404** |

## Tenant Isolation Guarantees & Known Limitations

- Every protected service receives `req.auth` derived from the verified JWT — never from a client-supplied `clinicId` in the request body or query string.
- Cross-clinic department associations are blocked at **two layers**: the service checks clinic ownership, and PostgreSQL enforces a composite foreign key `(department_id, clinic_id) REFERENCES departments(id, clinic_id)`.
- Single-record cross-clinic reads/mutations return `404` on `/departments`, `/doctors`, `/staff`, `/queues`, and `/queue-entries` so attackers cannot enumerate IDs belonging to other clinics.
- **Doctor scoping (Day 2):** Linked doctors can view, toggle availability, call next, start, and complete **only** their own assigned queue (`403` otherwise). Only `admin` and `receptionist` may open queues, register walk-ins, confirm arrival/payment, cancel, mark no-show, override priority, or correct timestamps.
- **Public QR & patient token security (Day 2):**
  - Patient access tokens use 32 random bytes (`crypto.randomBytes(32).toString('base64url')`). Only the **SHA-256 hash** is stored in `queue_entries.patient_access_token_hash`; the raw token is returned once on creation and never replayed on idempotent retries.
  - Sequential database IDs are never used as patient credentials.
  - `GET /api/v1/public/patient-status/:accessToken` returns only that token's own safe status — never patient phone numbers, display names, or other patients' records.
  - `GET /api/v1/public/clinics/:clinicSlug` exposes only safe clinic metadata and open doctor queues (zero patient data).
  - Fixed-window in-memory rate limits protect public QR registration (`15 req/min/IP`) and status checks (`60 req/min/IP`).
- **Audit integrity:** Overrides and timestamp corrections require a mandatory `reason` (min 3 chars), preserve original state in append-only `queue_events`, and set `is_ml_reliable = false`.
- **Known limitation:** Login rate limiting, account bootstrap CLI, refresh/revocation token lists, and distributed rate limiting remain out of scope for Day 2.
- **Secret handling:** `.env`, keys, dumps, and ML artifacts are ignored via `.gitignore`. Only placeholder names live in `.env.example`.
