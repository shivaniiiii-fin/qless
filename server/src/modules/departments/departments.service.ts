import type { AuthContext } from '../auth/auth.types.js';
import { forbiddenError, notFoundError } from '../../utils/errors.js';
import type { DepartmentsRepository } from './departments.repository.js';
import type {
  CreateDepartmentInput,
  Department,
  UpdateDepartmentInput,
} from './departments.types.js';

export function createDepartmentsService(repo: DepartmentsRepository) {
  return {
    listForClinic(auth: AuthContext): Promise<Department[]> {
      return repo.listByClinic(auth.clinicId);
    },

    async createDepartment(
      auth: AuthContext,
      input: CreateDepartmentInput,
    ): Promise<Department> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can create departments');
      }
      return repo.create(auth.clinicId, input);
    },

    async updateDepartment(
      auth: AuthContext,
      departmentId: string,
      input: UpdateDepartmentInput,
    ): Promise<Department> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can update departments');
      }
      const updated = await repo.updateInClinic(
        departmentId,
        auth.clinicId,
        input,
      );
      if (!updated) {
        throw notFoundError('Department');
      }
      return updated;
    },
  };
}
