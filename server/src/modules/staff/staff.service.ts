import type { AuthContext, SafeStaffUser } from '../auth/auth.types.js';
import { hashPassword } from '../auth/password.js';
import type { DoctorsRepository } from '../doctors/doctors.repository.js';
import {
  conflictError,
  forbiddenError,
  notFoundError,
  validationError,
} from '../../utils/errors.js';
import type { StaffRepository } from './staff.repository.js';
import type { CreateStaffInput, UpdateStaffInput } from './staff.types.js';

export function createStaffService(
  staffRepo: StaffRepository,
  doctorsRepo: DoctorsRepository,
  saltRounds?: number,
) {
  return {
    async listStaff(auth: AuthContext): Promise<SafeStaffUser[]> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can view staff accounts');
      }
      return staffRepo.listSafeByClinic(auth.clinicId);
    },

    async createStaff(
      auth: AuthContext,
      input: CreateStaffInput,
    ): Promise<SafeStaffUser> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can create staff accounts');
      }

      const existing = await staffRepo.findByEmailForAuth(input.email);
      if (existing) {
        throw conflictError('An account with this email already exists');
      }

      let doctorId: string | null = null;
      if (input.role === 'doctor' && input.doctorId) {
        const doctorInClinic = await doctorsRepo.findByDoctorInClinic(
          input.doctorId,
          auth.clinicId,
        );
        if (!doctorInClinic) {
          throw validationError('Doctor is not associated with this clinic');
        }
        doctorId = input.doctorId;
      }

      const passwordHash = await hashPassword(input.password, saltRounds);
      return staffRepo.create({
        clinicId: auth.clinicId,
        doctorId,
        email: input.email.toLowerCase(),
        passwordHash,
        fullName: input.fullName,
        role: input.role,
      });
    },

    async updateStaff(
      auth: AuthContext,
      targetUserId: string,
      input: UpdateStaffInput,
    ): Promise<SafeStaffUser> {
      if (auth.role !== 'admin') {
        throw forbiddenError('Only clinic administrators can update staff accounts');
      }

      if (auth.userId === targetUserId && input.isActive === false) {
        throw validationError('You cannot deactivate your own account');
      }

      const updated = await staffRepo.updateInClinic(
        targetUserId,
        auth.clinicId,
        input,
      );
      if (!updated) {
        throw notFoundError('Staff member');
      }
      return updated;
    },
  };
}
