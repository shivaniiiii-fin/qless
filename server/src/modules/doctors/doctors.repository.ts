import type { DatabaseHandle, DbClient } from '../../config/database.js';
import type {
  ClinicDoctor,
  CreateDoctorInClinicInput,
  LinkExistingDoctorInput,
  UpdateDoctorClinicSettingsInput,
} from './doctors.types.js';

interface ClinicDoctorRow {
  doctor_id: string;
  clinic_id: string;
  association_id: string;
  full_name: string;
  specialty: string | null;
  registration_number: string | null;
  department_id: string | null;
  default_consult_duration_minutes: number;
  consultation_fee_display: string | number | null;
  room_label: string | null;
  is_accepting_queue: boolean;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapClinicDoctorRow(row: ClinicDoctorRow): ClinicDoctor {
  return {
    doctorId: row.doctor_id,
    clinicId: row.clinic_id,
    associationId: row.association_id,
    fullName: row.full_name,
    specialty: row.specialty,
    registrationNumber: row.registration_number,
    departmentId: row.department_id,
    defaultConsultDurationMinutes: row.default_consult_duration_minutes,
    consultationFeeDisplay:
      row.consultation_fee_display === null
        ? null
        : Number(row.consultation_fee_display),
    roomLabel: row.room_label,
    isAcceptingQueue: row.is_accepting_queue,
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

export interface DoctorsRepository {
  listByClinic(clinicId: string): Promise<ClinicDoctor[]>;
  findByDoctorInClinic(
    doctorId: string,
    clinicId: string,
  ): Promise<ClinicDoctor | null>;
  doctorExists(doctorId: string): Promise<boolean>;
  createDoctorAndAssociate(
    clinicId: string,
    input: CreateDoctorInClinicInput,
  ): Promise<ClinicDoctor>;
  associateExistingDoctor(
    clinicId: string,
    input: LinkExistingDoctorInput,
  ): Promise<ClinicDoctor>;
  updateClinicSettings(
    doctorId: string,
    clinicId: string,
    input: UpdateDoctorClinicSettingsInput,
  ): Promise<ClinicDoctor | null>;
}

const SELECT_CLINIC_DOCTORS = `
  SELECT
    d.id AS doctor_id,
    dc.clinic_id,
    dc.id AS association_id,
    d.full_name,
    d.specialty,
    d.registration_number,
    dc.department_id,
    dc.default_consult_duration_minutes,
    dc.consultation_fee_display,
    dc.room_label,
    dc.is_accepting_queue,
    dc.is_active,
    dc.created_at,
    dc.updated_at
  FROM doctor_clinics dc
  INNER JOIN doctors d ON d.id = dc.doctor_id
`;

async function queryDoctorInClinic(
  client: DbClient,
  doctorId: string,
  clinicId: string,
): Promise<ClinicDoctor | null> {
  const result = await client.query<ClinicDoctorRow>(
    `${SELECT_CLINIC_DOCTORS}
     WHERE dc.doctor_id = $1 AND dc.clinic_id = $2`,
    [doctorId, clinicId],
  );
  const row = result.rows[0];
  return row ? mapClinicDoctorRow(row) : null;
}

export function createPgDoctorsRepository(
  db: DatabaseHandle,
): DoctorsRepository {
  return {
    async listByClinic(clinicId: string): Promise<ClinicDoctor[]> {
      const result = await db.query<ClinicDoctorRow>(
        `${SELECT_CLINIC_DOCTORS}
         WHERE dc.clinic_id = $1
         ORDER BY d.full_name ASC`,
        [clinicId],
      );
      return result.rows.map(mapClinicDoctorRow);
    },

    findByDoctorInClinic(
      doctorId: string,
      clinicId: string,
    ): Promise<ClinicDoctor | null> {
      return queryDoctorInClinic(db, doctorId, clinicId);
    },

    async doctorExists(doctorId: string): Promise<boolean> {
      const result = await db.query<{ id: string }>(
        `SELECT id FROM doctors WHERE id = $1`,
        [doctorId],
      );
      return result.rows.length > 0;
    },

    async createDoctorAndAssociate(
      clinicId: string,
      input: CreateDoctorInClinicInput,
    ): Promise<ClinicDoctor> {
      return db.withTransaction(async (client) => {
        const docResult = await client.query<{ id: string }>(
          `INSERT INTO doctors (full_name, specialty, registration_number)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [
            input.fullName,
            input.specialty ?? null,
            input.registrationNumber ?? null,
          ],
        );
        const doctorId = docResult.rows[0].id;

        await client.query(
          `INSERT INTO doctor_clinics (
             doctor_id,
             clinic_id,
             department_id,
             default_consult_duration_minutes,
             consultation_fee_display,
             room_label,
             is_accepting_queue
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            doctorId,
            clinicId,
            input.departmentId ?? null,
            input.defaultConsultDurationMinutes,
            input.consultationFeeDisplay ?? null,
            input.roomLabel ?? null,
            input.isAcceptingQueue,
          ],
        );

        const created = await queryDoctorInClinic(client, doctorId, clinicId);
        return created!;
      });
    },

    async associateExistingDoctor(
      clinicId: string,
      input: LinkExistingDoctorInput,
    ): Promise<ClinicDoctor> {
      await db.query(
        `INSERT INTO doctor_clinics (
           doctor_id,
           clinic_id,
           department_id,
           default_consult_duration_minutes,
           consultation_fee_display,
           room_label,
           is_accepting_queue
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          input.doctorId,
          clinicId,
          input.departmentId ?? null,
          input.defaultConsultDurationMinutes,
          input.consultationFeeDisplay ?? null,
          input.roomLabel ?? null,
          input.isAcceptingQueue,
        ],
      );
      const created = await queryDoctorInClinic(db, input.doctorId, clinicId);
      return created!;
    },

    async updateClinicSettings(
      doctorId: string,
      clinicId: string,
      input: UpdateDoctorClinicSettingsInput,
    ): Promise<ClinicDoctor | null> {
      const setClauses: string[] = [];
      const values: unknown[] = [];

      if (input.departmentId !== undefined) {
        values.push(input.departmentId);
        setClauses.push(`department_id = $${values.length}`);
      }
      if (input.defaultConsultDurationMinutes !== undefined) {
        values.push(input.defaultConsultDurationMinutes);
        setClauses.push(`default_consult_duration_minutes = $${values.length}`);
      }
      if (input.consultationFeeDisplay !== undefined) {
        values.push(input.consultationFeeDisplay);
        setClauses.push(`consultation_fee_display = $${values.length}`);
      }
      if (input.roomLabel !== undefined) {
        values.push(input.roomLabel);
        setClauses.push(`room_label = $${values.length}`);
      }
      if (input.isAcceptingQueue !== undefined) {
        values.push(input.isAcceptingQueue);
        setClauses.push(`is_accepting_queue = $${values.length}`);
      }
      if (input.isActive !== undefined) {
        values.push(input.isActive);
        setClauses.push(`is_active = $${values.length}`);
      }

      if (setClauses.length === 0) {
        return queryDoctorInClinic(db, doctorId, clinicId);
      }

      setClauses.push('updated_at = NOW()');
      values.push(doctorId, clinicId);

      const updateResult = await db.query<{ id: string }>(
        `UPDATE doctor_clinics
         SET ${setClauses.join(', ')}
         WHERE doctor_id = $${values.length - 1} AND clinic_id = $${values.length}
         RETURNING id`,
        values,
      );

      if (updateResult.rows.length === 0) {
        return null;
      }

      return queryDoctorInClinic(db, doctorId, clinicId);
    },
  };
}
