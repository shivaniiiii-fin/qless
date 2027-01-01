import type { DbClient } from '../../config/database.js';
import type {
  CreateDepartmentInput,
  Department,
  UpdateDepartmentInput,
} from './departments.types.js';

interface DepartmentRow {
  id: string;
  clinic_id: string;
  name: string;
  description: string | null;
  default_consult_duration_minutes: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapDepartmentRow(row: DepartmentRow): Department {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    name: row.name,
    description: row.description,
    defaultConsultDurationMinutes: row.default_consult_duration_minutes,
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

export interface DepartmentsRepository {
  listByClinic(clinicId: string): Promise<Department[]>;
  findByIdInClinic(id: string, clinicId: string): Promise<Department | null>;
  create(clinicId: string, input: CreateDepartmentInput): Promise<Department>;
  updateInClinic(
    id: string,
    clinicId: string,
    input: UpdateDepartmentInput,
  ): Promise<Department | null>;
}

export function createPgDepartmentsRepository(
  db: DbClient,
): DepartmentsRepository {
  return {
    async listByClinic(clinicId: string): Promise<Department[]> {
      const result = await db.query<DepartmentRow>(
        `SELECT * FROM departments
         WHERE clinic_id = $1
         ORDER BY name ASC`,
        [clinicId],
      );
      return result.rows.map(mapDepartmentRow);
    },

    async findByIdInClinic(
      id: string,
      clinicId: string,
    ): Promise<Department | null> {
      const result = await db.query<DepartmentRow>(
        `SELECT * FROM departments WHERE id = $1 AND clinic_id = $2`,
        [id, clinicId],
      );
      const row = result.rows[0];
      return row ? mapDepartmentRow(row) : null;
    },

    async create(
      clinicId: string,
      input: CreateDepartmentInput,
    ): Promise<Department> {
      const result = await db.query<DepartmentRow>(
        `INSERT INTO departments (
           clinic_id, name, description, default_consult_duration_minutes
         )
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [
          clinicId,
          input.name,
          input.description ?? null,
          input.defaultConsultDurationMinutes,
        ],
      );
      return mapDepartmentRow(result.rows[0]);
    },

    async updateInClinic(
      id: string,
      clinicId: string,
      input: UpdateDepartmentInput,
    ): Promise<Department | null> {
      const setClauses: string[] = [];
      const values: unknown[] = [];

      if (input.name !== undefined) {
        values.push(input.name);
        setClauses.push(`name = $${values.length}`);
      }
      if (input.description !== undefined) {
        values.push(input.description);
        setClauses.push(`description = $${values.length}`);
      }
      if (input.defaultConsultDurationMinutes !== undefined) {
        values.push(input.defaultConsultDurationMinutes);
        setClauses.push(`default_consult_duration_minutes = $${values.length}`);
      }
      if (input.isActive !== undefined) {
        values.push(input.isActive);
        setClauses.push(`is_active = $${values.length}`);
      }

      if (setClauses.length === 0) {
        return this.findByIdInClinic(id, clinicId);
      }

      setClauses.push('updated_at = NOW()');
      values.push(id, clinicId);

      const result = await db.query<DepartmentRow>(
        `UPDATE departments
         SET ${setClauses.join(', ')}
         WHERE id = $${values.length - 1} AND clinic_id = $${values.length}
         RETURNING *`,
        values,
      );
      const row = result.rows[0];
      return row ? mapDepartmentRow(row) : null;
    },
  };
}
