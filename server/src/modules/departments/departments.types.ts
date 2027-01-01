import { z } from 'zod';

export interface Department {
  id: string;
  clinicId: string;
  name: string;
  description: string | null;
  defaultConsultDurationMinutes: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const createDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(400).nullable().optional(),
    defaultConsultDurationMinutes: z
      .number()
      .int()
      .min(1)
      .max(240)
      .default(15),
  })
  .strict();

export const updateDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(400).nullable().optional(),
    defaultConsultDurationMinutes: z.number().int().min(1).max(240).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
