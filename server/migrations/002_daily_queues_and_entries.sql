-- Qless Day 2 Schema: Daily Queues, Queue Entries, Payment Confirmations & Audit Events
-- Naming convention matches Day 1 (`clinics`, `departments`, `doctors`, `doctor_clinics`, `users`).
-- Remote joining, Socket.IO, and ML prediction tables are intentionally deferred to Days 3-4.

CREATE TABLE IF NOT EXISTS queues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL,
  queue_date DATE NOT NULL,
  token_prefix TEXT NOT NULL DEFAULT 'A'
    CHECK (token_prefix ~ '^[A-Z]{1,3}$'),
  last_token_number INTEGER NOT NULL DEFAULT 0
    CHECK (last_token_number >= 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'paused', 'closed')),
  is_doctor_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (clinic_id, doctor_id, queue_date),
  -- Guarantees a queue can only exist for a doctor associated with that clinic.
  FOREIGN KEY (doctor_id, clinic_id)
    REFERENCES doctor_clinics(doctor_id, clinic_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_queues_clinic_date
  ON queues(clinic_id, queue_date DESC);

CREATE TABLE IF NOT EXISTS queue_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id UUID NOT NULL REFERENCES queues(id) ON DELETE RESTRICT,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  token_number INTEGER NOT NULL CHECK (token_number > 0),
  token_code TEXT NOT NULL,
  -- Day 2 supports walk-in and in-clinic QR walk-in only. Remote joining is Day 3.
  source TEXT NOT NULL CHECK (source IN ('walk_in', 'qr_walk_in')),
  patient_display_name TEXT NOT NULL,
  patient_phone TEXT,
  -- SHA-256 hex digest of a 32-byte random access token. Raw token is never stored.
  patient_access_token_hash TEXT NOT NULL UNIQUE,
  idempotency_key TEXT,
  -- Distinct operational facts modeled separately per Section 3.1 of the workbook.
  arrival_status TEXT NOT NULL
    CHECK (arrival_status IN ('not_arrived', 'arrived', 'expired')),
  payment_status TEXT NOT NULL
    CHECK (payment_status IN ('not_required', 'pending', 'confirmed')),
  eligibility_status TEXT NOT NULL
    CHECK (eligibility_status IN ('pending', 'eligible', 'removed')),
  consultation_status TEXT NOT NULL
    CHECK (consultation_status IN ('waiting', 'called', 'in_consultation', 'completed', 'cancelled', 'no_show')),
  -- 0 = normal FIFO; > 0 only via staff-authorised override with mandatory reason.
  priority_order INTEGER NOT NULL DEFAULT 0 CHECK (priority_order >= 0),
  eligible_at TIMESTAMPTZ,
  called_at TIMESTAMPTZ,
  consultation_started_at TIMESTAMPTZ,
  consultation_completed_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  -- Flipped to FALSE on overrides or manual timestamp corrections so Day 4 ML excludes them.
  is_ml_reliable BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (queue_id, token_number),
  UNIQUE (queue_id, token_code),
  UNIQUE (queue_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_queue_entries_ordering
  ON queue_entries(queue_id, eligibility_status, consultation_status, priority_order DESC, eligible_at ASC, token_number ASC);

CREATE INDEX IF NOT EXISTS idx_queue_entries_clinic_doctor
  ON queue_entries(clinic_id, doctor_id);

-- Operational record confirming reception received the clinic fee directly.
-- Qless does NOT process, transfer, verify, or refund payments.
CREATE TABLE IF NOT EXISTS payment_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  queue_entry_id UUID NOT NULL UNIQUE REFERENCES queue_entries(id) ON DELETE RESTRICT,
  confirmed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  note TEXT,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_confirmations_clinic
  ON payment_confirmations(clinic_id, confirmed_at DESC);

-- Append-only operational history and audit trail. Never silently overwritten or deleted.
CREATE TABLE IF NOT EXISTS queue_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  queue_id UUID NOT NULL REFERENCES queues(id) ON DELETE RESTRICT,
  queue_entry_id UUID REFERENCES queue_entries(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('staff', 'patient_qr', 'system')),
  event_type TEXT NOT NULL,
  previous_state JSONB,
  new_state JSONB,
  reason TEXT,
  is_ml_reliable BOOLEAN NOT NULL DEFAULT TRUE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_queue_events_entry
  ON queue_events(queue_entry_id, recorded_at ASC);

CREATE INDEX IF NOT EXISTS idx_queue_events_queue
  ON queue_events(clinic_id, queue_id, recorded_at DESC);
