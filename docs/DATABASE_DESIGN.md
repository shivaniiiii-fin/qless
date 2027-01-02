# Qless — Database Design (Day 1 Schema)

Qless uses **PostgreSQL 13+** via `DATABASE_URL`. MongoDB is not used.

## Naming Convention

`clinics` represents both clinics and hospitals consistently across SQL tables and API routes, distinguished by `facility_type` (`'clinic'` or `'hospital'`).

## ER Diagram (Day 1 Tables)

```mermaid
erDiagram
  clinics ||--o{ departments : has
  clinics ||--o{ doctor_clinics : employs
  doctors ||--o{ doctor_clinics : works_at
  departments ||--o{ doctor_clinics : groups
  clinics ||--o{ users : scopes
  doctors ||--o| users : links_login

  clinics {
    uuid id PK
    text name
    text slug UK
    text facility_type
    boolean remote_joining_enabled
    boolean require_payment_confirm_walkin
    boolean require_payment_confirm_remote
    integer remote_arrival_lead_minutes
  }

  departments {
    uuid id PK
    uuid clinic_id FK
    text name
    integer default_consult_duration_minutes
    boolean is_active
  }

  doctors {
    uuid id PK
    text full_name
    text specialty
    text registration_number UK
    boolean is_active
  }

  doctor_clinics {
    uuid id PK
    uuid doctor_id FK
    uuid clinic_id FK
    uuid department_id FK
    integer default_consult_duration_minutes
    numeric consultation_fee_display
    text room_label
    boolean is_accepting_queue
    boolean is_active
  }

  users {
    uuid id PK
    uuid clinic_id FK
    uuid doctor_id FK
    text email UK
    text password_hash
    text full_name
    text role
    boolean is_active
    timestamptz last_login_at
  }
```

## Tables Implemented in `001_initial_schema.sql`

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `schema_migrations` | Tracks applied migration filenames so rerunning migrations skips already-applied files. | `PRIMARY KEY (filename)` |
| `clinics` | Stores clinic/hospital identity, hours, and queue/payment-confirmation policy defaults. | `slug UNIQUE`, `facility_type CHECK`, `remote_arrival_lead_minutes CHECK (0..120)` |
| `departments` | Clinic-scoped departments (e.g., Pediatrics, General Medicine). | `UNIQUE (clinic_id, name)`, `UNIQUE (id, clinic_id)` for composite FK integrity, index on `clinic_id` |
| `doctors` | Doctor identity only. Deliberately excludes global consultation duration so settings stay clinic-specific. | `registration_number UNIQUE` |
| `doctor_clinics` | Per-clinic operational settings for each doctor (`default_consult_duration_minutes`, `room_label`, `consultation_fee_display`, `is_accepting_queue`). | `UNIQUE (doctor_id, clinic_id)`, composite FK `(department_id, clinic_id) REFERENCES departments(id, clinic_id) ON DELETE RESTRICT`, indexes on `clinic_id`, `doctor_id`, `department_id` |
| `users` | Authenticated staff accounts scoped to one clinic. | `email UNIQUE CHECK (email = LOWER(email))`, `role CHECK ('admin','doctor','receptionist')`, `CHECK (role = 'doctor' OR doctor_id IS NULL)`, indexes on `clinic_id`, `doctor_id` |

## Payment & Privacy Boundaries

- `consultation_fee_display` is informational text/amount shown to patients (`"Consultation fee is payable directly at the clinic reception counter."`). No online payments or financial transactions are stored.
- No diagnosis or medical-record columns exist anywhere in the schema.

## Day 2 Tables Implemented in `002_daily_queues_and_entries.sql`

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `queues` | Daily queue instance scoped to a clinic + doctor + date, tracking `token_prefix`, `last_token_number`, `status` (`open`/`paused`/`closed`), and `is_doctor_available`. | `UNIQUE (clinic_id, doctor_id, queue_date)`, composite FK `(doctor_id, clinic_id) REFERENCES doctor_clinics(doctor_id, clinic_id) ON DELETE RESTRICT`, index on `(clinic_id, queue_date DESC)` |
| `queue_entries` | Walk-in and in-clinic QR walk-in entries with **separate** `arrival_status`, `payment_status`, `eligibility_status`, `consultation_status`, `priority_order`, server timestamps, `patient_access_token_hash`, `idempotency_key`, and `is_ml_reliable`. | `UNIQUE (queue_id, token_number)`, `UNIQUE (queue_id, token_code)`, `UNIQUE (queue_id, idempotency_key)`, `UNIQUE (patient_access_token_hash)`, ordering index on `(queue_id, eligibility_status, consultation_status, priority_order DESC, eligible_at ASC, token_number ASC)` |
| `payment_confirmations` | Staff operational record confirming the clinic received the consultation fee directly. Not a payment gateway transaction. | `UNIQUE (queue_entry_id)`, FK to `clinics`, `queue_entries`, and `users` |
| `queue_events` | Append-only audit log storing actor, `actor_type`, `event_type`, `previous_state` (JSONB), `new_state` (JSONB), `reason`, `is_ml_reliable`, and server `recorded_at`. | Indexes on `(queue_entry_id, recorded_at ASC)` and `(clinic_id, queue_id, recorded_at DESC)` |

### Queue Lifecycle & Transaction Safety

- **Distinct facts:** `source` (`walk_in` | `qr_walk_in`), `arrival_status` (`not_arrived` | `arrived` | `expired`), `payment_status` (`not_required` | `pending` | `confirmed`), `eligibility_status` (`pending` | `eligible` | `removed`), and `consultation_status` (`waiting` | `called` | `in_consultation` | `completed` | `cancelled` | `no_show`).
- **Allowed consultation transitions:** `waiting → called | cancelled | no_show`, `called → in_consultation | waiting | cancelled | no_show`, `in_consultation → completed | cancelled`. `completed`, `cancelled`, and `no_show` are terminal.
- **Token allocation:** Runs inside a PostgreSQL transaction locking the `queues` row with `FOR UPDATE`. `idempotency_key` is checked before incrementing `last_token_number` so retries never burn tokens.
- **Call next:** Uses `FOR UPDATE SKIP LOCKED` ordered by `priority_order DESC, eligible_at ASC, token_number ASC`.
- **Historical preservation:** Records are never deleted. Timestamp corrections preserve the original value in `queue_events.previous_state` and mark `is_ml_reliable = FALSE`.

*Deferred to Days 3–4:* Remote joining fields/requests, waiting-room display credentials, and `prediction_history`.

## Migration Procedure

```bash
npm run migrate
```

The runner creates `schema_migrations`, sorts `.sql` files in `server/migrations/`, executes each unapplied migration inside a PostgreSQL transaction, and records its filename. Re-running `npm run migrate` safely skips already-applied files.
