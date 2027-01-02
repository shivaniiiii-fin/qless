import crypto from 'node:crypto';
import { hashPassword } from '../src/modules/auth/password.js';
import type { SafeStaffUser, StaffUserRecord } from '../src/modules/auth/auth.types.js';
import type { ClinicsRepository } from '../src/modules/clinics/clinics.repository.js';
import type { Clinic } from '../src/modules/clinics/clinics.types.js';
import type { DepartmentsRepository } from '../src/modules/departments/departments.repository.js';
import type { Department } from '../src/modules/departments/departments.types.js';
import type { DoctorsRepository } from '../src/modules/doctors/doctors.repository.js';
import type { ClinicDoctor } from '../src/modules/doctors/doctors.types.js';
import type { StaffRepository } from '../src/modules/staff/staff.repository.js';
import type { QueuesRepository } from '../src/modules/queues/queues.repository.js';
import type {
  DailyQueue,
  PaymentConfirmation,
  QueueEntry,
  QueueEvent,
} from '../src/modules/queues/queues.types.js';
import {
  assertCanTransitionConsultation,
  compareQueueOrder,
  deriveEligibilityStatus,
} from '../src/modules/queues/queueState.js';
import {
  formatTokenCode,
  generatePatientAccessToken,
} from '../src/modules/queues/tokens.js';
import { conflictError, notFoundError } from '../src/utils/errors.js';
import type { AppConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';

export const CLINIC_A_ID = '11111111-1111-4111-8111-111111111111';
export const CLINIC_B_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-chars!';
export const TEST_PASSWORD = 'StrongTestPassword123!';

export function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    databaseUrl: null,
    jwtSecret: TEST_JWT_SECRET,
    jwtExpiresIn: '1h',
    clientOrigins: ['http://localhost:5173'],
    cookieName: 'qless_session',
    cookieSecure: false,
    pgSsl: false,
    ...overrides,
  };
}

interface DoctorIdentity {
  id: string;
  fullName: string;
  specialty: string | null;
  registrationNumber: string | null;
}

interface StoredQueueEntry extends QueueEntry {
  patientAccessTokenHash: string;
  idempotencyKey: string | null;
}

export async function createInMemoryTestContext(
  configOverrides: Partial<AppConfig> = {},
  appOverrides: { qrRateLimitMax?: number; statusRateLimitMax?: number } = {},
) {
  const now = new Date().toISOString();

  const clinics = new Map<string, Clinic>([
    [
      CLINIC_A_ID,
      {
        id: CLINIC_A_ID,
        name: 'Sunrise Clinic',
        slug: 'sunrise-clinic',
        facilityType: 'clinic',
        address: 'Sector 12',
        phone: null,
        timezone: 'Asia/Kolkata',
        openingTime: '09:00',
        closingTime: '18:00',
        remoteJoiningEnabled: false,
        requirePaymentConfirmWalkin: false,
        requirePaymentConfirmRemote: true,
        remoteArrivalLeadMinutes: 10,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      CLINIC_B_ID,
      {
        id: CLINIC_B_ID,
        name: 'Riverdale Hospital',
        slug: 'riverdale-hospital',
        facilityType: 'hospital',
        address: 'Station Road',
        phone: null,
        timezone: 'Asia/Kolkata',
        openingTime: '08:00',
        closingTime: '20:00',
        remoteJoiningEnabled: true,
        requirePaymentConfirmWalkin: true,
        requirePaymentConfirmRemote: true,
        remoteArrivalLeadMinutes: 15,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);

  const departments = new Map<string, Department>();
  const doctors = new Map<string, DoctorIdentity>();
  const doctorClinics = new Map<string, ClinicDoctor>();
  const staff = new Map<string, StaffUserRecord>();
  const queues = new Map<string, DailyQueue>();
  const entries = new Map<string, StoredQueueEntry>();
  const paymentConfirmations = new Map<string, PaymentConfirmation>();
  const events: QueueEvent[] = [];

  const defaultHash = await hashPassword(TEST_PASSWORD, 4);

  const seedUsers: StaffUserRecord[] = [
    {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      clinicId: CLINIC_A_ID,
      doctorId: null,
      email: 'admin.a@qless.test',
      passwordHash: defaultHash,
      fullName: 'Admin Clinic A',
      role: 'admin',
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'aaaa2222-2222-4222-8222-222222222222',
      clinicId: CLINIC_A_ID,
      doctorId: null,
      email: 'reception.a@qless.test',
      passwordHash: defaultHash,
      fullName: 'Reception Clinic A',
      role: 'receptionist',
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'aaaa3333-3333-4333-8333-333333333333',
      clinicId: CLINIC_A_ID,
      doctorId: null,
      email: 'doctor.a@qless.test',
      passwordHash: defaultHash,
      fullName: 'Doctor Clinic A',
      role: 'doctor',
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'bbbb1111-1111-4111-8111-111111111111',
      clinicId: CLINIC_B_ID,
      doctorId: null,
      email: 'admin.b@qless.test',
      passwordHash: defaultHash,
      fullName: 'Admin Clinic B',
      role: 'admin',
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'bbbb4444-4444-4444-8444-444444444444',
      clinicId: CLINIC_A_ID,
      doctorId: null,
      email: 'inactive.a@qless.test',
      passwordHash: defaultHash,
      fullName: 'Inactive Staff',
      role: 'receptionist',
      isActive: false,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const user of seedUsers) {
    staff.set(user.id, user);
  }

  const clinicsRepo: ClinicsRepository = {
    async findById(id) {
      return clinics.get(id) ?? null;
    },
    async findBySlug(slug) {
      const normalized = slug.trim().toLowerCase();
      return (
        Array.from(clinics.values()).find(
          (c) => c.slug === normalized && c.isActive,
        ) ?? null
      );
    },
    async updateById(id, input) {
      const existing = clinics.get(id);
      if (!existing) {
        return null;
      }
      const updated: Clinic = {
        ...existing,
        ...input,
        updatedAt: new Date().toISOString(),
      };
      clinics.set(id, updated);
      return updated;
    },
  };

  const departmentsRepo: DepartmentsRepository = {
    async listByClinic(clinicId) {
      return Array.from(departments.values()).filter(
        (dept) => dept.clinicId === clinicId,
      );
    },
    async findByIdInClinic(id, clinicId) {
      const dept = departments.get(id);
      return dept && dept.clinicId === clinicId ? dept : null;
    },
    async create(clinicId, input) {
      const timestamp = new Date().toISOString();
      const dept: Department = {
        id: crypto.randomUUID(),
        clinicId,
        name: input.name,
        description: input.description ?? null,
        defaultConsultDurationMinutes: input.defaultConsultDurationMinutes,
        isActive: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      departments.set(dept.id, dept);
      return dept;
    },
    async updateInClinic(id, clinicId, input) {
      const existing = departments.get(id);
      if (!existing || existing.clinicId !== clinicId) {
        return null;
      }
      const updated: Department = {
        ...existing,
        ...input,
        updatedAt: new Date().toISOString(),
      };
      departments.set(id, updated);
      return updated;
    },
  };

  const assocKey = (doctorId: string, clinicId: string) =>
    `${doctorId}:${clinicId}`;

  const doctorsRepo: DoctorsRepository = {
    async listByClinic(clinicId) {
      return Array.from(doctorClinics.values()).filter(
        (dc) => dc.clinicId === clinicId,
      );
    },
    async findByDoctorInClinic(doctorId, clinicId) {
      return doctorClinics.get(assocKey(doctorId, clinicId)) ?? null;
    },
    async doctorExists(doctorId) {
      return doctors.has(doctorId);
    },
    async createDoctorAndAssociate(clinicId, input) {
      const timestamp = new Date().toISOString();
      const doctorId = crypto.randomUUID();
      doctors.set(doctorId, {
        id: doctorId,
        fullName: input.fullName,
        specialty: input.specialty ?? null,
        registrationNumber: input.registrationNumber ?? null,
      });
      const entry: ClinicDoctor = {
        doctorId,
        clinicId,
        associationId: crypto.randomUUID(),
        fullName: input.fullName,
        specialty: input.specialty ?? null,
        registrationNumber: input.registrationNumber ?? null,
        departmentId: input.departmentId ?? null,
        defaultConsultDurationMinutes: input.defaultConsultDurationMinutes,
        consultationFeeDisplay: input.consultationFeeDisplay ?? null,
        roomLabel: input.roomLabel ?? null,
        isAcceptingQueue: input.isAcceptingQueue,
        isActive: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      doctorClinics.set(assocKey(doctorId, clinicId), entry);
      return entry;
    },
    async associateExistingDoctor(clinicId, input) {
      const doc = doctors.get(input.doctorId)!;
      const timestamp = new Date().toISOString();
      const entry: ClinicDoctor = {
        doctorId: doc.id,
        clinicId,
        associationId: crypto.randomUUID(),
        fullName: doc.fullName,
        specialty: doc.specialty,
        registrationNumber: doc.registrationNumber,
        departmentId: input.departmentId ?? null,
        defaultConsultDurationMinutes: input.defaultConsultDurationMinutes,
        consultationFeeDisplay: input.consultationFeeDisplay ?? null,
        roomLabel: input.roomLabel ?? null,
        isAcceptingQueue: input.isAcceptingQueue,
        isActive: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      doctorClinics.set(assocKey(doc.id, clinicId), entry);
      return entry;
    },
    async updateClinicSettings(doctorId, clinicId, input) {
      const key = assocKey(doctorId, clinicId);
      const existing = doctorClinics.get(key);
      if (!existing) {
        return null;
      }
      const updated: ClinicDoctor = {
        ...existing,
        ...input,
        updatedAt: new Date().toISOString(),
      };
      doctorClinics.set(key, updated);
      return updated;
    },
  };

  function toSafeStaff(record: StaffUserRecord): SafeStaffUser {
    const { passwordHash: _omitted, ...safe } = record;
    return safe;
  }

  const staffRepo: StaffRepository = {
    async findByEmailForAuth(email) {
      const normalized = email.trim().toLowerCase();
      return (
        Array.from(staff.values()).find((u) => u.email === normalized) ?? null
      );
    },
    async findSafeByIdInClinic(userId, clinicId) {
      const user = staff.get(userId);
      if (!user || user.clinicId !== clinicId) {
        return null;
      }
      return toSafeStaff(user);
    },
    async listSafeByClinic(clinicId) {
      return Array.from(staff.values())
        .filter((u) => u.clinicId === clinicId)
        .map(toSafeStaff);
    },
    async create(record) {
      const timestamp = new Date().toISOString();
      const created: StaffUserRecord = {
        id: crypto.randomUUID(),
        clinicId: record.clinicId,
        doctorId: record.doctorId,
        email: record.email.toLowerCase(),
        passwordHash: record.passwordHash,
        fullName: record.fullName,
        role: record.role,
        isActive: true,
        lastLoginAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      staff.set(created.id, created);
      return toSafeStaff(created);
    },
    async updateInClinic(userId, clinicId, updates) {
      const existing = staff.get(userId);
      if (!existing || existing.clinicId !== clinicId) {
        return null;
      }
      const updated: StaffUserRecord = {
        ...existing,
        ...updates,
        updatedAt: new Date().toISOString(),
      };
      staff.set(userId, updated);
      return toSafeStaff(updated);
    },
    async recordLoginTimestamp(userId) {
      const existing = staff.get(userId);
      if (existing) {
        existing.lastLoginAt = new Date().toISOString();
      }
    },
  };

  function stripSecretFields(entry: StoredQueueEntry): QueueEntry {
    const {
      patientAccessTokenHash: _h,
      idempotencyKey: _k,
      ...publicEntry
    } = entry;
    return publicEntry;
  }

  function pushEvent(
    ev: Omit<QueueEvent, 'id' | 'recordedAt' | 'isMlReliable'> & {
      isMlReliable?: boolean;
    },
  ) {
    events.push({
      id: crypto.randomUUID(),
      recordedAt: new Date().toISOString(),
      isMlReliable: ev.isMlReliable ?? true,
      ...ev,
    });
  }

  const queuesRepo: QueuesRepository = {
    async findOrCreateDailyQueue(params) {
      const existing = Array.from(queues.values()).find(
        (q) =>
          q.clinicId === params.clinicId &&
          q.doctorId === params.doctorId &&
          q.queueDate === params.queueDate,
      );
      if (existing) {
        return { queue: { ...existing }, created: false };
      }
      const ts = new Date().toISOString();
      const created: DailyQueue = {
        id: crypto.randomUUID(),
        clinicId: params.clinicId,
        doctorId: params.doctorId,
        queueDate: params.queueDate,
        tokenPrefix: params.tokenPrefix,
        lastTokenNumber: 0,
        status: 'open',
        isDoctorAvailable: true,
        createdAt: ts,
        updatedAt: ts,
      };
      queues.set(created.id, created);
      pushEvent({
        clinicId: params.clinicId,
        queueId: created.id,
        queueEntryId: null,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'queue_created',
        previousState: null,
        newState: { status: created.status, tokenPrefix: created.tokenPrefix },
        reason: null,
      });
      return { queue: { ...created }, created: true };
    },

    async listQueuesByClinic(clinicId, queueDate, doctorId) {
      return Array.from(queues.values()).filter(
        (q) =>
          q.clinicId === clinicId &&
          (!queueDate || q.queueDate === queueDate) &&
          (!doctorId || q.doctorId === doctorId),
      );
    },

    async findQueueByIdInClinic(queueId, clinicId) {
      const q = queues.get(queueId);
      return q && q.clinicId === clinicId ? { ...q } : null;
    },

    async findOpenQueueForDoctor(clinicId, doctorId, queueDate) {
      return (
        Array.from(queues.values()).find(
          (q) =>
            q.clinicId === clinicId &&
            q.doctorId === doctorId &&
            q.queueDate === queueDate &&
            q.status === 'open',
        ) ?? null
      );
    },

    async updateQueueStatus(params) {
      const q = queues.get(params.queueId);
      if (!q || q.clinicId !== params.clinicId) {
        return null;
      }
      const prev = q.status;
      q.status = params.status;
      q.updatedAt = new Date().toISOString();
      pushEvent({
        clinicId: params.clinicId,
        queueId: q.id,
        queueEntryId: null,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'queue_status_changed',
        previousState: { status: prev },
        newState: { status: q.status },
        reason: params.reason ?? null,
      });
      return { ...q };
    },

    async updateDoctorAvailability(params) {
      const q = queues.get(params.queueId);
      if (!q || q.clinicId !== params.clinicId) {
        return null;
      }
      const prev = q.isDoctorAvailable;
      q.isDoctorAvailable = params.isDoctorAvailable;
      q.updatedAt = new Date().toISOString();
      pushEvent({
        clinicId: params.clinicId,
        queueId: q.id,
        queueEntryId: null,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'doctor_availability_changed',
        previousState: { isDoctorAvailable: prev },
        newState: { isDoctorAvailable: q.isDoctorAvailable },
        reason: params.reason ?? null,
      });
      return { ...q };
    },

    async listEntriesByQueue(queueId, clinicId) {
      return Array.from(entries.values())
        .filter((e) => e.queueId === queueId && e.clinicId === clinicId)
        .sort(compareQueueOrder)
        .map(stripSecretFields);
    },

    async findEntryByIdInClinic(entryId, clinicId) {
      const entry = entries.get(entryId);
      return entry && entry.clinicId === clinicId
        ? stripSecretFields(entry)
        : null;
    },

    async findEntryByAccessTokenHash(tokenHash) {
      const entry = Array.from(entries.values()).find(
        (e) => e.patientAccessTokenHash === tokenHash,
      );
      return entry ? stripSecretFields(entry) : null;
    },

    async registerEntryWithToken(params) {
      const q = queues.get(params.queueId);
      if (!q || q.clinicId !== params.clinicId) {
        throw notFoundError('Queue');
      }
      if (params.idempotencyKey) {
        const duplicate = Array.from(entries.values()).find(
          (e) =>
            e.queueId === params.queueId &&
            e.idempotencyKey === params.idempotencyKey,
        );
        if (duplicate) {
          return {
            entry: stripSecretFields(duplicate),
            patientAccessToken: null,
            replayed: true,
            paymentConfirmation: null,
          };
        }
      }
      if (q.status !== 'open') {
        throw conflictError(
          `Queue is currently '${q.status}' and is not accepting new registrations`,
        );
      }

      q.lastTokenNumber += 1;
      const tokenNumber = q.lastTokenNumber;
      const tokenCode = formatTokenCode(q.tokenPrefix, tokenNumber);
      const { rawToken, tokenHash } = generatePatientAccessToken();
      const eligibilityStatus = deriveEligibilityStatus(
        params.arrivalStatus,
        params.paymentStatus,
        'waiting',
      );
      const ts = new Date().toISOString();

      const stored: StoredQueueEntry = {
        id: crypto.randomUUID(),
        queueId: q.id,
        clinicId: params.clinicId,
        doctorId: params.doctorId,
        tokenNumber,
        tokenCode,
        source: params.source,
        patientDisplayName: params.patientDisplayName,
        patientPhone: params.patientPhone,
        patientAccessTokenHash: tokenHash,
        idempotencyKey: params.idempotencyKey,
        arrivalStatus: params.arrivalStatus,
        paymentStatus: params.paymentStatus,
        eligibilityStatus,
        consultationStatus: 'waiting',
        priorityOrder: 0,
        eligibleAt: eligibilityStatus === 'eligible' ? ts : null,
        calledAt: null,
        consultationStartedAt: null,
        consultationCompletedAt: null,
        endedAt: null,
        isMlReliable: true,
        createdByUserId: params.actorUserId,
        createdAt: ts,
        updatedAt: ts,
      };
      entries.set(stored.id, stored);

      pushEvent({
        clinicId: params.clinicId,
        queueId: q.id,
        queueEntryId: stored.id,
        actorUserId: params.actorUserId,
        actorType: params.actorType,
        eventType:
          params.source === 'walk_in'
            ? 'entry_registered_walk_in'
            : 'entry_registered_qr',
        previousState: null,
        newState: {
          tokenCode,
          arrivalStatus: stored.arrivalStatus,
          paymentStatus: params.recordSeparatePaymentConfirmation
            ? 'pending'
            : stored.paymentStatus,
          eligibilityStatus: params.recordSeparatePaymentConfirmation
            ? 'pending'
            : stored.eligibilityStatus,
        },
        reason: null,
      });

      let paymentConfirmation: PaymentConfirmation | null = null;
      if (
        params.recordSeparatePaymentConfirmation &&
        params.actorUserId &&
        params.paymentStatus === 'confirmed'
      ) {
        paymentConfirmation = {
          id: crypto.randomUUID(),
          clinicId: params.clinicId,
          queueEntryId: stored.id,
          confirmedByUserId: params.actorUserId,
          note: params.paymentConfirmationNote ?? null,
          confirmedAt: ts,
        };
        paymentConfirmations.set(stored.id, paymentConfirmation);
        pushEvent({
          clinicId: params.clinicId,
          queueId: q.id,
          queueEntryId: stored.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'payment_confirmed',
          previousState: { paymentStatus: 'pending' },
          newState: { paymentStatus: 'confirmed' },
          reason: params.paymentConfirmationNote ?? null,
        });
      }

      if (stored.eligibilityStatus === 'eligible') {
        pushEvent({
          clinicId: params.clinicId,
          queueId: q.id,
          queueEntryId: stored.id,
          actorUserId: params.actorUserId,
          actorType: params.actorType,
          eventType: 'became_eligible',
          previousState: null,
          newState: { eligibilityStatus: 'eligible', eligibleAt: stored.eligibleAt },
          reason: null,
        });
      }

      return {
        entry: stripSecretFields(stored),
        patientAccessToken: rawToken,
        replayed: false,
        paymentConfirmation,
      };
    },

    async confirmArrival(params) {
      const e = entries.get(params.entryId);
      if (!e || e.clinicId !== params.clinicId) {
        throw notFoundError('Queue entry');
      }
      if (e.arrivalStatus === 'arrived') {
        throw conflictError('Arrival has already been confirmed for this token');
      }
      const prev = { arrivalStatus: e.arrivalStatus, eligibilityStatus: e.eligibilityStatus };
      e.arrivalStatus = 'arrived';
      e.eligibilityStatus = deriveEligibilityStatus(e.arrivalStatus, e.paymentStatus, e.consultationStatus);
      if (e.eligibilityStatus === 'eligible' && !e.eligibleAt) {
        e.eligibleAt = new Date().toISOString();
      }
      e.updatedAt = new Date().toISOString();
      pushEvent({
        clinicId: e.clinicId,
        queueId: e.queueId,
        queueEntryId: e.id,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'arrival_confirmed',
        previousState: prev,
        newState: { arrivalStatus: e.arrivalStatus, eligibilityStatus: e.eligibilityStatus },
        reason: params.reason ?? null,
      });
      return stripSecretFields(e);
    },

    async confirmPayment(params) {
      const e = entries.get(params.entryId);
      if (!e || e.clinicId !== params.clinicId) {
        throw notFoundError('Queue entry');
      }
      if (e.paymentStatus === 'confirmed') {
        throw conflictError('Payment confirmation has already been recorded');
      }
      if (e.paymentStatus === 'not_required') {
        throw conflictError('Payment confirmation is not required for this entry');
      }
      const ts = new Date().toISOString();
      const paymentConfirmation: PaymentConfirmation = {
        id: crypto.randomUUID(),
        clinicId: e.clinicId,
        queueEntryId: e.id,
        confirmedByUserId: params.actorUserId,
        note: params.note ?? null,
        confirmedAt: ts,
      };
      paymentConfirmations.set(e.id, paymentConfirmation);

      const prev = { paymentStatus: e.paymentStatus, eligibilityStatus: e.eligibilityStatus };
      e.paymentStatus = 'confirmed';
      e.eligibilityStatus = deriveEligibilityStatus(e.arrivalStatus, e.paymentStatus, e.consultationStatus);
      if (e.eligibilityStatus === 'eligible' && !e.eligibleAt) {
        e.eligibleAt = ts;
      }
      e.updatedAt = ts;
      pushEvent({
        clinicId: e.clinicId,
        queueId: e.queueId,
        queueEntryId: e.id,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'payment_confirmed',
        previousState: prev,
        newState: { paymentStatus: e.paymentStatus, eligibilityStatus: e.eligibilityStatus },
        reason: params.note ?? null,
      });
      return { entry: stripSecretFields(e), paymentConfirmation };
    },

    async callNextEligible(params) {
      const q = queues.get(params.queueId);
      if (!q || q.clinicId !== params.clinicId) {
        throw notFoundError('Queue');
      }
      if (q.status !== 'open') {
        throw conflictError(`Cannot call next patient while queue is '${q.status}'`);
      }
      if (!q.isDoctorAvailable) {
        throw conflictError('Doctor is currently marked unavailable');
      }
      const active = Array.from(entries.values()).find(
        (e) =>
          e.queueId === q.id &&
          (e.consultationStatus === 'called' ||
            e.consultationStatus === 'in_consultation'),
      );
      if (active) {
        throw conflictError(`Token ${active.tokenCode} is already active`);
      }
      const next = Array.from(entries.values())
        .filter(
          (e) =>
            e.queueId === q.id &&
            e.eligibilityStatus === 'eligible' &&
            e.consultationStatus === 'waiting',
        )
        .sort(compareQueueOrder)[0];
      if (!next) {
        throw notFoundError('Eligible waiting patient');
      }
      const ts = new Date().toISOString();
      next.consultationStatus = 'called';
      next.calledAt = ts;
      next.updatedAt = ts;
      pushEvent({
        clinicId: next.clinicId,
        queueId: next.queueId,
        queueEntryId: next.id,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'patient_called',
        previousState: { consultationStatus: 'waiting' },
        newState: { consultationStatus: 'called', calledAt: ts },
        reason: null,
      });
      return stripSecretFields(next);
    },

    async transitionConsultation(params) {
      const e = entries.get(params.entryId);
      if (!e || e.clinicId !== params.clinicId) {
        throw notFoundError('Queue entry');
      }
      assertCanTransitionConsultation(e.consultationStatus, params.toStatus);
      if (params.toStatus === 'in_consultation') {
        const q = queues.get(e.queueId);
        if (q && !q.isDoctorAvailable) {
          throw conflictError('Doctor is currently marked unavailable');
        }
      }
      const prev = {
        consultationStatus: e.consultationStatus,
        eligibilityStatus: e.eligibilityStatus,
      };
      const ts = new Date().toISOString();
      e.consultationStatus = params.toStatus;
      if (
        params.toStatus === 'completed' ||
        params.toStatus === 'cancelled' ||
        params.toStatus === 'no_show'
      ) {
        e.eligibilityStatus = 'removed';
      }
      if (params.toStatus === 'in_consultation') {
        e.consultationStartedAt = ts;
      } else if (params.toStatus === 'completed') {
        e.consultationCompletedAt = ts;
      } else {
        e.endedAt = ts;
      }
      e.updatedAt = ts;

      const eventMap = {
        in_consultation: 'consultation_started',
        completed: 'consultation_completed',
        cancelled: 'entry_cancelled',
        no_show: 'entry_no_show',
      } as const;
      pushEvent({
        clinicId: e.clinicId,
        queueId: e.queueId,
        queueEntryId: e.id,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: eventMap[params.toStatus],
        previousState: prev,
        newState: {
          consultationStatus: e.consultationStatus,
          eligibilityStatus: e.eligibilityStatus,
        },
        reason: params.reason ?? null,
      });
      return stripSecretFields(e);
    },

    async overrideEntry(params) {
      const e = entries.get(params.entryId);
      if (!e || e.clinicId !== params.clinicId) {
        throw notFoundError('Queue entry');
      }
      const prev = {
        priorityOrder: e.priorityOrder,
        consultationStatus: e.consultationStatus,
        eligibilityStatus: e.eligibilityStatus,
      };
      if (params.priorityOrder !== undefined) {
        e.priorityOrder = params.priorityOrder;
      }
      if (params.consultationStatus !== undefined) {
        e.consultationStatus = params.consultationStatus;
      }
      e.eligibilityStatus = deriveEligibilityStatus(
        e.arrivalStatus,
        e.paymentStatus,
        e.consultationStatus,
      );
      e.isMlReliable = false;
      e.updatedAt = new Date().toISOString();
      pushEvent({
        clinicId: e.clinicId,
        queueId: e.queueId,
        queueEntryId: e.id,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'entry_overridden',
        previousState: prev,
        newState: {
          priorityOrder: e.priorityOrder,
          consultationStatus: e.consultationStatus,
          eligibilityStatus: e.eligibilityStatus,
        },
        reason: params.reason,
        isMlReliable: false,
      });
      return stripSecretFields(e);
    },

    async correctTimestamp(params) {
      const e = entries.get(params.entryId);
      if (!e || e.clinicId !== params.clinicId) {
        throw notFoundError('Queue entry');
      }
      const previousIso = e[params.field];
      e[params.field] = params.correctedAt;
      e.isMlReliable = false;
      e.updatedAt = new Date().toISOString();
      pushEvent({
        clinicId: e.clinicId,
        queueId: e.queueId,
        queueEntryId: e.id,
        actorUserId: params.actorUserId,
        actorType: 'staff',
        eventType: 'timestamp_corrected',
        previousState: { [params.field]: previousIso },
        newState: { [params.field]: params.correctedAt },
        reason: params.reason,
        isMlReliable: false,
      });
      return stripSecretFields(e);
    },

    async listEventsByQueue(queueId, clinicId) {
      return events
        .filter((ev) => ev.queueId === queueId && ev.clinicId === clinicId)
        .reverse();
    },

    async listEventsByEntry(entryId, clinicId) {
      return events.filter(
        (ev) => ev.queueEntryId === entryId && ev.clinicId === clinicId,
      );
    },
  };

  const app = createApp({
    config: createTestConfig(configOverrides),
    dbChecker: {
      isConfigured: () => false,
      ping: async () => false,
    },
    clinicsRepo,
    departmentsRepo,
    doctorsRepo,
    staffRepo,
    queuesRepo,
    passwordSaltRounds: 4,
    qrRateLimitMax: appOverrides.qrRateLimitMax,
    statusRateLimitMax: appOverrides.statusRateLimitMax,
  });

  return { app, staff, entries, events, paymentConfirmations };
}
