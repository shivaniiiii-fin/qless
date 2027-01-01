import { z } from 'zod';

export type FacilityType = 'clinic' | 'hospital';

export interface Clinic {
  id: string;
  name: string;
  slug: string;
  facilityType: FacilityType;
  address: string | null;
  phone: string | null;
  timezone: string;
  openingTime: string | null;
  closingTime: string | null;
  remoteJoiningEnabled: boolean;
  requirePaymentConfirmWalkin: boolean;
  requirePaymentConfirmRemote: boolean;
  remoteArrivalLeadMinutes: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const updateClinicSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    facilityType: z.enum(['clinic', 'hospital']).optional(),
    address: z.string().trim().max(500).nullable().optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    openingTime: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Use HH:MM format')
      .nullable()
      .optional(),
    closingTime: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Use HH:MM format')
      .nullable()
      .optional(),
    remoteJoiningEnabled: z.boolean().optional(),
    requirePaymentConfirmWalkin: z.boolean().optional(),
    requirePaymentConfirmRemote: z.boolean().optional(),
    remoteArrivalLeadMinutes: z.number().int().min(0).max(120).optional(),
  })
  .strict();

export type UpdateClinicInput = z.infer<typeof updateClinicSchema>;
