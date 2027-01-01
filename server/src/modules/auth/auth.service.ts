import { z } from 'zod';
import type { StaffRepository } from '../staff/staff.repository.js';
import type { AuthContext, SafeStaffUser } from './auth.types.js';
import { signAuthToken } from './jwt.js';
import { verifyPassword } from './password.js';
import {
  AppError,
  notFoundError,
  unauthorizedError,
} from '../../utils/errors.js';

export const loginSchema = z
  .object({
    email: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;

export interface AuthServiceOptions {
  jwtSecret: string | null;
  jwtExpiresIn: string;
}

export function createAuthService(
  staffRepo: StaffRepository,
  options: AuthServiceOptions,
) {
  return {
    async login(
      input: LoginInput,
    ): Promise<{ user: SafeStaffUser; token: string }> {
      if (!options.jwtSecret) {
        throw new AppError(
          503,
          'AUTH_NOT_CONFIGURED',
          'Authentication signing secret is not configured',
        );
      }

      const record = await staffRepo.findByEmailForAuth(input.email);
      if (!record || !record.isActive) {
        // Use the same generic error message to avoid user enumeration.
        throw unauthorizedError('Invalid email or password');
      }

      const passwordMatches = await verifyPassword(
        input.password,
        record.passwordHash,
      );
      if (!passwordMatches) {
        throw unauthorizedError('Invalid email or password');
      }

      await staffRepo.recordLoginTimestamp(record.id);

      const { passwordHash: _omitted, ...safeUser } = record;
      const token = signAuthToken(
        {
          sub: safeUser.id,
          clinicId: safeUser.clinicId,
          doctorId: safeUser.doctorId,
          role: safeUser.role,
          email: safeUser.email,
        },
        options.jwtSecret,
        options.jwtExpiresIn,
      );

      return { user: safeUser, token };
    },

    async getCurrentUser(auth: AuthContext): Promise<SafeStaffUser> {
      const user = await staffRepo.findSafeByIdInClinic(
        auth.userId,
        auth.clinicId,
      );
      if (!user || !user.isActive) {
        throw notFoundError('User');
      }
      return user;
    },
  };
}
