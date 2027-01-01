import type { DbClient } from '../../config/database.js';
import type {
  SafeStaffUser,
  StaffRole,
  StaffUserRecord,
} from '../auth/auth.types.js';

interface StaffRow {
  id: string;
  clinic_id: string;
  doctor_id: string | null;
  email: string;
  password_hash?: string;
  full_name: string;
  role: StaffRole;
  is_active: boolean;
  last_login_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSafeRow(row: StaffRow): SafeStaffUser {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    doctorId: row.doctor_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at ? toIso(row.last_login_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export interface CreateStaffRecord {
  clinicId: string;
  doctorId: string | null;
  email: string;
  passwordHash: string;
  fullName: string;
  role: StaffRole;
}

export interface UpdateStaffRecord {
  fullName?: string;
  role?: StaffRole;
  isActive?: boolean;
}

export interface StaffRepository {
  findByEmailForAuth(email: string): Promise<StaffUserRecord | null>;
  findSafeByIdInClinic(
    userId: string,
    clinicId: string,
  ): Promise<SafeStaffUser | null>;
  listSafeByClinic(clinicId: string): Promise<SafeStaffUser[]>;
  create(record: CreateStaffRecord): Promise<SafeStaffUser>;
  updateInClinic(
    userId: string,
    clinicId: string,
    updates: UpdateStaffRecord,
  ): Promise<SafeStaffUser | null>;
  recordLoginTimestamp(userId: string): Promise<void>;
}

const SAFE_COLUMNS = `
  id, clinic_id, doctor_id, email, full_name, role, is_active,
  last_login_at, created_at, updated_at
`;

export function createPgStaffRepository(db: DbClient): StaffRepository {
  return {
    async findByEmailForAuth(email: string): Promise<StaffUserRecord | null> {
      const normalized = email.trim().toLowerCase();
      const result = await db.query<StaffRow>(
        `SELECT ${SAFE_COLUMNS}, password_hash
         FROM users
         WHERE email = $1`,
        [normalized],
      );
      const row = result.rows[0];
      if (!row || !row.password_hash) {
        return null;
      }
      return {
        ...mapSafeRow(row),
        passwordHash: row.password_hash,
      };
    },

    async findSafeByIdInClinic(
      userId: string,
      clinicId: string,
    ): Promise<SafeStaffUser | null> {
      const result = await db.query<StaffRow>(
        `SELECT ${SAFE_COLUMNS}
         FROM users
         WHERE id = $1 AND clinic_id = $2`,
        [userId, clinicId],
      );
      const row = result.rows[0];
      return row ? mapSafeRow(row) : null;
    },

    async listSafeByClinic(clinicId: string): Promise<SafeStaffUser[]> {
      const result = await db.query<StaffRow>(
        `SELECT ${SAFE_COLUMNS}
         FROM users
         WHERE clinic_id = $1
         ORDER BY full_name ASC`,
        [clinicId],
      );
      return result.rows.map(mapSafeRow);
    },

    async create(record: CreateStaffRecord): Promise<SafeStaffUser> {
      const result = await db.query<StaffRow>(
        `INSERT INTO users (
           clinic_id, doctor_id, email, password_hash, full_name, role
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${SAFE_COLUMNS}`,
        [
          record.clinicId,
          record.doctorId,
          record.email.toLowerCase(),
          record.passwordHash,
          record.fullName,
          record.role,
        ],
      );
      return mapSafeRow(result.rows[0]);
    },

    async updateInClinic(
      userId: string,
      clinicId: string,
      updates: UpdateStaffRecord,
    ): Promise<SafeStaffUser | null> {
      const setClauses: string[] = [];
      const values: unknown[] = [];

      if (updates.fullName !== undefined) {
        values.push(updates.fullName);
        setClauses.push(`full_name = $${values.length}`);
      }
      if (updates.role !== undefined) {
        values.push(updates.role);
        setClauses.push(`role = $${values.length}`);
      }
      if (updates.isActive !== undefined) {
        values.push(updates.isActive);
        setClauses.push(`is_active = $${values.length}`);
      }

      if (setClauses.length === 0) {
        return this.findSafeByIdInClinic(userId, clinicId);
      }

      setClauses.push('updated_at = NOW()');
      values.push(userId, clinicId);

      const result = await db.query<StaffRow>(
        `UPDATE users
         SET ${setClauses.join(', ')}
         WHERE id = $${values.length - 1} AND clinic_id = $${values.length}
         RETURNING ${SAFE_COLUMNS}`,
        values,
      );
      const row = result.rows[0];
      return row ? mapSafeRow(row) : null;
    },

    async recordLoginTimestamp(userId: string): Promise<void> {
      await db.query(
        `UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [userId],
      );
    },
  };
}
