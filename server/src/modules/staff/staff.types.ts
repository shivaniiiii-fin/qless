import { z } from 'zod';

export const staffRoleSchema = z.enum(['admin', 'doctor', 'receptionist']);

export const createStaffSchema = z
  .object({
    email: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    fullName: z.string().trim().min(2).max(160),
    role: staffRoleSchema,
    doctorId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine(
    (data) => data.role === 'doctor' || !data.doctorId,
    {
      message: 'Only users with the doctor role may be linked to a doctor profile',
      path: ['doctorId'],
    },
  );

export const updateStaffSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160).optional(),
    role: staffRoleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
