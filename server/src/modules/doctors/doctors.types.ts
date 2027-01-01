import { z } from 'zod';

/**
 * Represents a doctor together with clinic-specific operational settings
 * from `doctor_clinics`. Operational values such as consultation duration and
 * room label vary per clinic when a doctor practices at multiple clinics.
 */
export interface ClinicDoctor {
  doctorId: string;
  clinicId: string;
  associationId: string;
  fullName: string;
  specialty: string | null;
  registrationNumber: string | null;
  departmentId: string | null;
  defaultConsultDurationMinutes: number;
  consultationFeeDisplay: number | null;
  roomLabel: string | null;
  isAcceptingQueue: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const createDoctorInClinicSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160),
    specialty: z.string().trim().max(120).nullable().optional(),
    registrationNumber: z.string().trim().max(80).nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    defaultConsultDurationMinutes: z
      .number()
      .int()
      .min(1)
      .max(240)
      .default(15),
    consultationFeeDisplay: z.number().min(0).max(1_000_000).nullable().optional(),
    roomLabel: z.string().trim().max(60).nullable().optional(),
    isAcceptingQueue: z.boolean().default(true),
  })
  .strict();

export const linkExistingDoctorSchema = z
  .object({
    doctorId: z.string().uuid(),
    departmentId: z.string().uuid().nullable().optional(),
    defaultConsultDurationMinutes: z
      .number()
      .int()
      .min(1)
      .max(240)
      .default(15),
    consultationFeeDisplay: z.number().min(0).max(1_000_000).nullable().optional(),
    roomLabel: z.string().trim().max(60).nullable().optional(),
    isAcceptingQueue: z.boolean().default(true),
  })
  .strict();

export const updateDoctorClinicSettingsSchema = z
  .object({
    departmentId: z.string().uuid().nullable().optional(),
    defaultConsultDurationMinutes: z.number().int().min(1).max(240).optional(),
    consultationFeeDisplay: z.number().min(0).max(1_000_000).nullable().optional(),
    roomLabel: z.string().trim().max(60).nullable().optional(),
    isAcceptingQueue: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type CreateDoctorInClinicInput = z.infer<
  typeof createDoctorInClinicSchema
>;
export type LinkExistingDoctorInput = z.infer<typeof linkExistingDoctorSchema>;
export type UpdateDoctorClinicSettingsInput = z.infer<
  typeof updateDoctorClinicSettingsSchema
>;
