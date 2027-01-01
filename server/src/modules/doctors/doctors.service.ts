import type { AuthContext } from '../auth/auth.types.js';
import type { DepartmentsRepository } from '../departments/departments.repository.js';
import {
  conflictError,
  forbiddenError,
  notFoundError,
  validationError,
} from '../../utils/errors.js';
import type { DoctorsRepository } from './doctors.repository.js';
import type {
  ClinicDoctor,
  CreateDoctorInClinicInput,
  LinkExistingDoctorInput,
  UpdateDoctorClinicSettingsInput,
} from './doctors.types.js';

export function createDoctorsService(
  doctorsRepo: DoctorsRepository,
  departmentsRepo: DepartmentsRepository,
) {
  async function assertDepartmentInClinic(
    departmentId: string | null | undefined,
    clinicId: string,
  ): Promise<void> {
    if (!departmentId) {
      return;
    }
    const department = await departmentsRepo.findByIdInClinic(
      departmentId,
      clinicId,
    );
    if (!department) {
      throw validationError('Department does not belong to this clinic');
    }
  }

  return {
    listForClinic(auth: AuthContext): Promise<ClinicDoctor[]> {
      return doctorsRepo.listByClinic(auth.clinicId);
    },

    async getDoctorInClinic(
      auth: AuthContext,
      doctorId: string,
    ): Promise<ClinicDoctor> {
      const doctor = await doctorsRepo.findByDoctorInClinic(
        doctorId,
        auth.clinicId,
      );
      if (!doctor) {
        // Return 404 rather than 403 to avoid disclosing whether a doctor works elsewhere.
        throw notFoundError('Doctor');
      }
      return doctor;
    },

    async createDoctor(
      auth: AuthContext,
      input: CreateDoctorInClinicInput,
    ): Promise<ClinicDoctor> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can add doctors');
      }
      await assertDepartmentInClinic(input.departmentId, auth.clinicId);
      return doctorsRepo.createDoctorAndAssociate(auth.clinicId, input);
    },

    async linkExistingDoctor(
      auth: AuthContext,
      input: LinkExistingDoctorInput,
    ): Promise<ClinicDoctor> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can associate doctors');
      }
      const exists = await doctorsRepo.doctorExists(input.doctorId);
      if (!exists) {
        throw notFoundError('Doctor');
      }
      const alreadyLinked = await doctorsRepo.findByDoctorInClinic(
        input.doctorId,
        auth.clinicId,
      );
      if (alreadyLinked) {
        throw conflictError('Doctor is already associated with this clinic');
      }
      await assertDepartmentInClinic(input.departmentId, auth.clinicId);
      return doctorsRepo.associateExistingDoctor(auth.clinicId, input);
    },

    async updateDoctorSettings(
      auth: AuthContext,
      doctorId: string,
      input: UpdateDoctorClinicSettingsInput,
    ): Promise<ClinicDoctor> {
      if (auth.role !== 'admin') {
        throw forbiddenError(
          'Only clinic administrators can update doctor operational settings',
        );
      }
      await assertDepartmentInClinic(input.departmentId, auth.clinicId);
      const updated = await doctorsRepo.updateClinicSettings(
        doctorId,
        auth.clinicId,
        input,
      );
      if (!updated) {
        throw notFoundError('Doctor');
      }
      return updated;
    },
  };
}
