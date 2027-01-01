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

export async function createInMemoryTestContext(
  configOverrides: Partial<AppConfig> = {},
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

  function toSafe(record: StaffUserRecord): SafeStaffUser {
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
      return toSafe(user);
    },
    async listSafeByClinic(clinicId) {
      return Array.from(staff.values())
        .filter((u) => u.clinicId === clinicId)
        .map(toSafe);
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
      return toSafe(created);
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
      return toSafe(updated);
    },
    async recordLoginTimestamp(userId) {
      const existing = staff.get(userId);
      if (existing) {
        existing.lastLoginAt = new Date().toISOString();
      }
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
    passwordSaltRounds: 4,
  });

  return { app, staff };
}
