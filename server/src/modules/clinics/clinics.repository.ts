import type { DbClient } from '../../config/database.js';
import type { Clinic, UpdateClinicInput } from './clinics.types.js';

interface ClinicRow {
  id: string;
  name: string;
  slug: string;
  facility_type: 'clinic' | 'hospital';
  address: string | null;
  phone: string | null;
  timezone: string;
  opening_time: string | null;
  closing_time: string | null;
  remote_joining_enabled: boolean;
  require_payment_confirm_walkin: boolean;
  require_payment_confirm_remote: boolean;
  remote_arrival_lead_minutes: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapClinicRow(row: ClinicRow): Clinic {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    facilityType: row.facility_type,
    address: row.address,
    phone: row.phone,
    timezone: row.timezone,
    openingTime: row.opening_time,
    closingTime: row.closing_time,
    remoteJoiningEnabled: row.remote_joining_enabled,
    requirePaymentConfirmWalkin: row.require_payment_confirm_walkin,
    requirePaymentConfirmRemote: row.require_payment_confirm_remote,
    remoteArrivalLeadMinutes: row.remote_arrival_lead_minutes,
    isActive: row.is_active,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : row.created_at,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : row.updated_at,
  };
}

export interface ClinicsRepository {
  findById(clinicId: string): Promise<Clinic | null>;
  findBySlug(slug: string): Promise<Clinic | null>;
  updateById(clinicId: string, input: UpdateClinicInput): Promise<Clinic | null>;
}

export function createPgClinicsRepository(db: DbClient): ClinicsRepository {
  return {
    async findById(clinicId: string): Promise<Clinic | null> {
      const result = await db.query<ClinicRow>(
        `SELECT * FROM clinics WHERE id = $1`,
        [clinicId],
      );
      const row = result.rows[0];
      return row ? mapClinicRow(row) : null;
    },

    async findBySlug(slug: string): Promise<Clinic | null> {
      const normalized = slug.trim().toLowerCase();
      const result = await db.query<ClinicRow>(
        `SELECT * FROM clinics WHERE slug = $1 AND is_active = TRUE`,
        [normalized],
      );
      const row = result.rows[0];
      return row ? mapClinicRow(row) : null;
    },

    async updateById(
      clinicId: string,
      input: UpdateClinicInput,
    ): Promise<Clinic | null> {
      const fieldMap: Array<[keyof UpdateClinicInput, string]> = [
        ['name', 'name'],
        ['facilityType', 'facility_type'],
        ['address', 'address'],
        ['phone', 'phone'],
        ['timezone', 'timezone'],
        ['openingTime', 'opening_time'],
        ['closingTime', 'closing_time'],
        ['remoteJoiningEnabled', 'remote_joining_enabled'],
        ['requirePaymentConfirmWalkin', 'require_payment_confirm_walkin'],
        ['requirePaymentConfirmRemote', 'require_payment_confirm_remote'],
        ['remoteArrivalLeadMinutes', 'remote_arrival_lead_minutes'],
      ];

      const setClauses: string[] = [];
      const values: unknown[] = [];

      for (const [key, column] of fieldMap) {
        if (input[key] !== undefined) {
          values.push(input[key]);
          setClauses.push(`${column} = $${values.length}`);
        }
      }

      if (setClauses.length === 0) {
        return this.findById(clinicId);
      }

      setClauses.push('updated_at = NOW()');
      values.push(clinicId);

      const result = await db.query<ClinicRow>(
        `UPDATE clinics
         SET ${setClauses.join(', ')}
         WHERE id = $${values.length}
         RETURNING *`,
        values,
      );
      const row = result.rows[0];
      return row ? mapClinicRow(row) : null;
    },
  };
}
