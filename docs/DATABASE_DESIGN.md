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
- Future Day 2 tables (`queues`, `queue_entries`, `queue_events`, `payment_confirmations`) will be added as new incremental migrations.

## Migration Procedure

```bash
npm run migrate
```

The runner creates `schema_migrations`, sorts `.sql` files in `server/migrations/`, executes each unapplied migration inside a PostgreSQL transaction, and records its filename. Re-running `npm run migrate` safely skips already-applied files.
