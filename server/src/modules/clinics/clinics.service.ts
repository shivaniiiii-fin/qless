import type { AuthContext } from '../auth/auth.types.js';
import { forbiddenError, notFoundError } from '../../utils/errors.js';
import type { ClinicsRepository } from './clinics.repository.js';
import type { Clinic, UpdateClinicInput } from './clinics.types.js';

export function createClinicsService(repo: ClinicsRepository) {
  return {
    async getClinicForUser(auth: AuthContext, clinicId: string): Promise<Clinic> {
      if (auth.clinicId !== clinicId) {
        throw forbiddenError('Access to another clinic is not allowed');
      }
      const clinic = await repo.findById(clinicId);
      if (!clinic) {
        throw notFoundError('Clinic');
      }
      return clinic;
    },

    async updateClinicSettings(
      auth: AuthContext,
      clinicId: string,
      input: UpdateClinicInput,
    ): Promise<Clinic> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can update clinic settings');
      }
      if (auth.clinicId !== clinicId) {
        throw forbiddenError('Access to another clinic is not allowed');
      }
      const updated = await repo.updateById(clinicId, input);
      if (!updated) {
        throw notFoundError('Clinic');
      }
      return updated;
    },
  };
}
