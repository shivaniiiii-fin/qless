-- Qless Day 1 Initial Schema (PostgreSQL 13+)
-- Naming convention: `clinics` represents both clinics and hospitals.
-- Operational queue tables (queues, queue_entries, queue_events, payment_confirmations)
-- are intentionally deferred to Day 2 so migrations stay incremental.

CREATE TABLE IF NOT EXISTS clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  facility_type TEXT NOT NULL DEFAULT 'clinic'
    CHECK (facility_type IN ('clinic', 'hospital')),
  address TEXT,
  phone TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  opening_time TIME,
  closing_time TIME,
  remote_joining_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  require_payment_confirm_walkin BOOLEAN NOT NULL DEFAULT FALSE,
  require_payment_confirm_remote BOOLEAN NOT NULL DEFAULT TRUE,
  remote_arrival_lead_minutes INTEGER NOT NULL DEFAULT 10
    CHECK (remote_arrival_lead_minutes BETWEEN 0 AND 120),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  default_consult_duration_minutes INTEGER NOT NULL DEFAULT 15
    CHECK (default_consult_duration_minutes BETWEEN 1 AND 240),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (clinic_id, name),
  -- Supports composite FK from doctor_clinics to prevent cross-clinic department links.
  UNIQUE (id, clinic_id)
);

CREATE INDEX IF NOT EXISTS idx_departments_clinic_id
  ON departments(clinic_id);

-- Doctors hold identity attributes only.
-- Clinic-specific operational settings live in doctor_clinics so a doctor
-- working at multiple clinics has independent settings per clinic.
CREATE TABLE IF NOT EXISTS doctors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  specialty TEXT,
  registration_number TEXT UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctor_clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  department_id UUID,
  default_consult_duration_minutes INTEGER NOT NULL DEFAULT 15
    CHECK (default_consult_duration_minutes BETWEEN 1 AND 240),
  -- Informational fee label only. Qless never processes online payments.
  consultation_fee_display NUMERIC(10, 2)
    CHECK (consultation_fee_display IS NULL OR consultation_fee_display >= 0),
  room_label TEXT,
  is_accepting_queue BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (doctor_id, clinic_id),
  FOREIGN KEY (department_id, clinic_id)
    REFERENCES departments(id, clinic_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_doctor_clinics_clinic_id
  ON doctor_clinics(clinic_id);

CREATE INDEX IF NOT EXISTS idx_doctor_clinics_doctor_id
  ON doctor_clinics(doctor_id);

CREATE INDEX IF NOT EXISTS idx_doctor_clinics_department_id
  ON doctor_clinics(department_id);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  doctor_id UUID REFERENCES doctors(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE CHECK (email = LOWER(email)),
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'doctor', 'receptionist')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Only doctor accounts may be linked to a doctor profile.
  CHECK (role = 'doctor' OR doctor_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_users_clinic_id
  ON users(clinic_id);

CREATE INDEX IF NOT EXISTS idx_users_doctor_id
  ON users(doctor_id);
