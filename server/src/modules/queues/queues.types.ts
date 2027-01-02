import { z } from 'zod';

export type QueueStatus = 'open' | 'paused' | 'closed';
export type QueueEntrySource = 'walk_in' | 'qr_walk_in';
export type ArrivalStatus = 'not_arrived' | 'arrived' | 'expired';
export type PaymentStatus = 'not_required' | 'pending' | 'confirmed';
export type EligibilityStatus = 'pending' | 'eligible' | 'removed';
export type ConsultationStatus =
  | 'waiting'
  | 'called'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';
export type QueueEventActorType = 'staff' | 'patient_qr' | 'system';

export interface DailyQueue {
  id: string;
  clinicId: string;
  doctorId: string;
  queueDate: string;
  tokenPrefix: string;
  lastTokenNumber: number;
  status: QueueStatus;
  isDoctorAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QueueEntry {
  id: string;
  queueId: string;
  clinicId: string;
  doctorId: string;
  tokenNumber: number;
  tokenCode: string;
  source: QueueEntrySource;
  patientDisplayName: string;
  patientPhone: string | null;
  arrivalStatus: ArrivalStatus;
  paymentStatus: PaymentStatus;
  eligibilityStatus: EligibilityStatus;
  consultationStatus: ConsultationStatus;
  priorityOrder: number;
  eligibleAt: string | null;
  calledAt: string | null;
  consultationStartedAt: string | null;
  consultationCompletedAt: string | null;
  endedAt: string | null;
  isMlReliable: boolean;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentConfirmation {
  id: string;
  clinicId: string;
  queueEntryId: string;
  confirmedByUserId: string;
  note: string | null;
  confirmedAt: string;
}

export interface QueueEvent {
  id: string;
  clinicId: string;
  queueId: string;
  queueEntryId: string | null;
  actorUserId: string | null;
  actorType: QueueEventActorType;
  eventType: string;
  previousState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  reason: string | null;
  isMlReliable: boolean;
  recordedAt: string;
}

export interface WaitEstimate {
  estimatedWaitMinutes: number;
  estimateSource: 'deterministic_baseline';
  disclaimer: string;
  computedAt: string;
}

export interface EnrichedQueueEntry extends QueueEntry {
  queuePosition: number | null;
  eligiblePeopleAhead: number | null;
  estimatedWaitMinutes: number | null;
  isOverdue: boolean;
}

export const openQueueSchema = z
  .object({
    doctorId: z.string().uuid(),
    queueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
      .optional(),
    tokenPrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{1,3}$/, 'Token prefix must be 1 to 3 uppercase letters')
      .default('A'),
  })
  .strict();

export const updateQueueStatusSchema = z
  .object({
    status: z.enum(['open', 'paused', 'closed']),
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const updateDoctorAvailabilitySchema = z
  .object({
    isDoctorAvailable: z.boolean(),
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const registerWalkInSchema = z
  .object({
    patientDisplayName: z.string().trim().min(1).max(120),
    patientPhone: z
      .string()
      .trim()
      .max(24)
      .nullable()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null)),
    paymentConfirmed: z.boolean().optional(),
    paymentNote: z.string().trim().max(240).nullable().optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  })
  .strict();

export const qrSelfRegisterSchema = z
  .object({
    doctorId: z.string().uuid(),
    patientDisplayName: z.string().trim().min(1).max(120),
    patientPhone: z
      .string()
      .trim()
      .max(24)
      .nullable()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null)),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  })
  .strict();

export const confirmPaymentSchema = z
  .object({
    note: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

export const reasonOptionalSchema = z
  .object({
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const reasonRequiredSchema = z
  .object({
    reason: z.string().trim().min(3, 'A clear reason (at least 3 characters) is required').max(400),
  })
  .strict();

export const overrideEntrySchema = z
  .object({
    priorityOrder: z.number().int().min(0).max(10).optional(),
    consultationStatus: z
      .enum(['waiting', 'called', 'in_consultation', 'completed', 'cancelled', 'no_show'])
      .optional(),
    reason: z
      .string()
      .trim()
      .min(3, 'Override reason (at least 3 characters) is required')
      .max(400),
  })
  .strict()
  .refine(
    (value) =>
      value.priorityOrder !== undefined ||
      value.consultationStatus !== undefined,
    { message: 'Provide priorityOrder or consultationStatus to override' },
  );

export const correctTimestampSchema = z
  .object({
    field: z.enum([
      'eligibleAt',
      'calledAt',
      'consultationStartedAt',
      'consultationCompletedAt',
    ]),
    correctedAt: z.string().datetime({ message: 'Use ISO-8601 UTC timestamp format' }),
    reason: z
      .string()
      .trim()
      .min(3, 'Correction reason (at least 3 characters) is required')
      .max(400),
  })
  .strict();

export type OpenQueueInput = z.infer<typeof openQueueSchema>;
export type UpdateQueueStatusInput = z.infer<typeof updateQueueStatusSchema>;
export type UpdateDoctorAvailabilityInput = z.infer<
  typeof updateDoctorAvailabilitySchema
>;
export type RegisterWalkInInput = z.infer<typeof registerWalkInSchema>;
export type QrSelfRegisterInput = z.infer<typeof qrSelfRegisterSchema>;
export type OverrideEntryInput = z.infer<typeof overrideEntrySchema>;
export type CorrectTimestampInput = z.infer<typeof correctTimestampSchema>;
