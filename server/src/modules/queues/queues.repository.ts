import type { DatabaseHandle, DbClient } from '../../config/database.js';
import { conflictError, notFoundError } from '../../utils/errors.js';
import { formatTokenCode, generatePatientAccessToken } from './tokens.js';
import { assertCanTransitionConsultation, deriveEligibilityStatus } from './queueState.js';
import type {
  ArrivalStatus,
  ConsultationStatus,
  DailyQueue,
  EligibilityStatus,
  PaymentConfirmation,
  PaymentStatus,
  QueueEntry,
  QueueEntrySource,
  QueueEvent,
  QueueEventActorType,
  QueueStatus,
} from './queues.types.js';

interface QueueRow {
  id: string;
  clinic_id: string;
  doctor_id: string;
  queue_date: Date | string;
  token_prefix: string;
  last_token_number: number;
  status: QueueStatus;
  is_doctor_available: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

interface QueueEntryRow {
  id: string;
  queue_id: string;
  clinic_id: string;
  doctor_id: string;
  token_number: number;
  token_code: string;
  source: QueueEntrySource;
  patient_display_name: string;
  patient_phone: string | null;
  patient_access_token_hash: string;
  idempotency_key: string | null;
  arrival_status: ArrivalStatus;
  payment_status: PaymentStatus;
  eligibility_status: EligibilityStatus;
  consultation_status: ConsultationStatus;
  priority_order: number;
  eligible_at: Date | string | null;
  called_at: Date | string | null;
  consultation_started_at: Date | string | null;
  consultation_completed_at: Date | string | null;
  ended_at: Date | string | null;
  is_ml_reliable: boolean;
  created_by_user_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface QueueEventRow {
  id: string;
  clinic_id: string;
  queue_id: string;
  queue_entry_id: string | null;
  actor_user_id: string | null;
  actor_type: QueueEventActorType;
  event_type: string;
  previous_state: Record<string, unknown> | null;
  new_state: Record<string, unknown> | null;
  reason: string | null;
  is_ml_reliable: boolean;
  recorded_at: Date | string;
}

interface PaymentConfirmationRow {
  id: string;
  clinic_id: string;
  queue_entry_id: string;
  confirmed_by_user_id: string;
  note: string | null;
  confirmed_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toDateOnly(value: Date | string): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return value.slice(0, 10);
}

function mapQueueRow(row: QueueRow): DailyQueue {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    doctorId: row.doctor_id,
    queueDate: toDateOnly(row.queue_date),
    tokenPrefix: row.token_prefix,
    lastTokenNumber: row.last_token_number,
    status: row.status,
    isDoctorAvailable: row.is_doctor_available,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapEntryRow(row: QueueEntryRow): QueueEntry {
  return {
    id: row.id,
    queueId: row.queue_id,
    clinicId: row.clinic_id,
    doctorId: row.doctor_id,
    tokenNumber: row.token_number,
    tokenCode: row.token_code,
    source: row.source,
    patientDisplayName: row.patient_display_name,
    patientPhone: row.patient_phone,
    arrivalStatus: row.arrival_status,
    paymentStatus: row.payment_status,
    eligibilityStatus: row.eligibility_status,
    consultationStatus: row.consultation_status,
    priorityOrder: row.priority_order,
    eligibleAt: row.eligible_at ? toIso(row.eligible_at) : null,
    calledAt: row.called_at ? toIso(row.called_at) : null,
    consultationStartedAt: row.consultation_started_at
      ? toIso(row.consultation_started_at)
      : null,
    consultationCompletedAt: row.consultation_completed_at
      ? toIso(row.consultation_completed_at)
      : null,
    endedAt: row.ended_at ? toIso(row.ended_at) : null,
    isMlReliable: row.is_ml_reliable,
    createdByUserId: row.created_by_user_id,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapEventRow(row: QueueEventRow): QueueEvent {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    queueId: row.queue_id,
    queueEntryId: row.queue_entry_id,
    actorUserId: row.actor_user_id,
    actorType: row.actor_type,
    eventType: row.event_type,
    previousState: row.previous_state,
    newState: row.new_state,
    reason: row.reason,
    isMlReliable: row.is_ml_reliable,
    recordedAt: toIso(row.recorded_at),
  };
}

function mapPaymentRow(row: PaymentConfirmationRow): PaymentConfirmation {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    queueEntryId: row.queue_entry_id,
    confirmedByUserId: row.confirmed_by_user_id,
    note: row.note,
    confirmedAt: toIso(row.confirmed_at),
  };
}

export interface OpenQueueParams {
  clinicId: string;
  doctorId: string;
  queueDate: string;
  tokenPrefix: string;
  actorUserId: string;
}

export interface RegisterEntryParams {
  queueId: string;
  clinicId: string;
  doctorId: string;
  source: QueueEntrySource;
  patientDisplayName: string;
  patientPhone: string | null;
  arrivalStatus: ArrivalStatus;
  paymentStatus: PaymentStatus;
  idempotencyKey: string | null;
  actorUserId: string | null;
  actorType: QueueEventActorType;
  paymentConfirmationNote?: string | null;
  recordSeparatePaymentConfirmation?: boolean;
}

export interface RegisterEntryResult {
  entry: QueueEntry;
  /** Returned only when newly created; never replayed for existing idempotent entries. */
  patientAccessToken: string | null;
  replayed: boolean;
  paymentConfirmation: PaymentConfirmation | null;
}

export interface QueuesRepository {
  findOrCreateDailyQueue(params: OpenQueueParams): Promise<{ queue: DailyQueue; created: boolean }>;
  listQueuesByClinic(clinicId: string, queueDate?: string, doctorId?: string): Promise<DailyQueue[]>;
  findQueueByIdInClinic(queueId: string, clinicId: string): Promise<DailyQueue | null>;
  findOpenQueueForDoctor(clinicId: string, doctorId: string, queueDate: string): Promise<DailyQueue | null>;
  updateQueueStatus(params: {
    queueId: string;
    clinicId: string;
    status: QueueStatus;
    actorUserId: string;
    reason?: string;
  }): Promise<DailyQueue | null>;
  updateDoctorAvailability(params: {
    queueId: string;
    clinicId: string;
    isDoctorAvailable: boolean;
    actorUserId: string;
    reason?: string;
  }): Promise<DailyQueue | null>;
  listEntriesByQueue(queueId: string, clinicId: string): Promise<QueueEntry[]>;
  findEntryByIdInClinic(entryId: string, clinicId: string): Promise<QueueEntry | null>;
  findEntryByAccessTokenHash(tokenHash: string): Promise<QueueEntry | null>;
  registerEntryWithToken(params: RegisterEntryParams): Promise<RegisterEntryResult>;
  confirmArrival(params: {
    entryId: string;
    clinicId: string;
    actorUserId: string;
    reason?: string;
  }): Promise<QueueEntry>;
  confirmPayment(params: {
    entryId: string;
    clinicId: string;
    actorUserId: string;
    note?: string | null;
  }): Promise<{ entry: QueueEntry; paymentConfirmation: PaymentConfirmation }>;
  callNextEligible(params: {
    queueId: string;
    clinicId: string;
    actorUserId: string;
  }): Promise<QueueEntry>;
  transitionConsultation(params: {
    entryId: string;
    clinicId: string;
    toStatus: 'in_consultation' | 'completed' | 'cancelled' | 'no_show';
    actorUserId: string;
    reason?: string;
  }): Promise<QueueEntry>;
  overrideEntry(params: {
    entryId: string;
    clinicId: string;
    actorUserId: string;
    priorityOrder?: number;
    consultationStatus?: ConsultationStatus;
    reason: string;
  }): Promise<QueueEntry>;
  correctTimestamp(params: {
    entryId: string;
    clinicId: string;
    actorUserId: string;
    field: 'eligibleAt' | 'calledAt' | 'consultationStartedAt' | 'consultationCompletedAt';
    correctedAt: string;
    reason: string;
  }): Promise<QueueEntry>;
  listEventsByQueue(queueId: string, clinicId: string): Promise<QueueEvent[]>;
  listEventsByEntry(entryId: string, clinicId: string): Promise<QueueEvent[]>;
}

async function appendEvent(
  client: DbClient,
  event: {
    clinicId: string;
    queueId: string;
    queueEntryId: string | null;
    actorUserId: string | null;
    actorType: QueueEventActorType;
    eventType: string;
    previousState?: Record<string, unknown> | null;
    newState?: Record<string, unknown> | null;
    reason?: string | null;
    isMlReliable?: boolean;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO queue_events (
       clinic_id, queue_id, queue_entry_id, actor_user_id, actor_type,
       event_type, previous_state, new_state, reason, is_ml_reliable
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)`,
    [
      event.clinicId,
      event.queueId,
      event.queueEntryId,
      event.actorUserId,
      event.actorType,
      event.eventType,
      event.previousState ? JSON.stringify(event.previousState) : null,
      event.newState ? JSON.stringify(event.newState) : null,
      event.reason ?? null,
      event.isMlReliable ?? true,
    ],
  );
}

const TIMESTAMP_COLUMN_MAP = {
  eligibleAt: 'eligible_at',
  calledAt: 'called_at',
  consultationStartedAt: 'consultation_started_at',
  consultationCompletedAt: 'consultation_completed_at',
} as const;

export function createPgQueuesRepository(db: DatabaseHandle): QueuesRepository {
  return {
    async findOrCreateDailyQueue(
      params: OpenQueueParams,
    ): Promise<{ queue: DailyQueue; created: boolean }> {
      return db.withTransaction(async (client) => {
        const existing = await client.query<QueueRow>(
          `SELECT * FROM queues
           WHERE clinic_id = $1 AND doctor_id = $2 AND queue_date = $3`,
          [params.clinicId, params.doctorId, params.queueDate],
        );
        if (existing.rows[0]) {
          return { queue: mapQueueRow(existing.rows[0]), created: false };
        }

        const inserted = await client.query<QueueRow>(
          `INSERT INTO queues (clinic_id, doctor_id, queue_date, token_prefix)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [params.clinicId, params.doctorId, params.queueDate, params.tokenPrefix],
        );
        const queue = mapQueueRow(inserted.rows[0]);
        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: queue.id,
          queueEntryId: null,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'queue_created',
          newState: {
            status: queue.status,
            queueDate: queue.queueDate,
            tokenPrefix: queue.tokenPrefix,
          },
        });
        return { queue, created: true };
      });
    },

    async listQueuesByClinic(
      clinicId: string,
      queueDate?: string,
      doctorId?: string,
    ): Promise<DailyQueue[]> {
      const conditions: string[] = ['clinic_id = $1'];
      const values: unknown[] = [clinicId];

      if (queueDate) {
        values.push(queueDate);
        conditions.push(`queue_date = $${values.length}`);
      }
      if (doctorId) {
        values.push(doctorId);
        conditions.push(`doctor_id = $${values.length}`);
      }

      const result = await db.query<QueueRow>(
        `SELECT * FROM queues
         WHERE ${conditions.join(' AND ')}
         ORDER BY queue_date DESC, created_at ASC`,
        values,
      );
      return result.rows.map(mapQueueRow);
    },

    async findQueueByIdInClinic(
      queueId: string,
      clinicId: string,
    ): Promise<DailyQueue | null> {
      const result = await db.query<QueueRow>(
        `SELECT * FROM queues WHERE id = $1 AND clinic_id = $2`,
        [queueId, clinicId],
      );
      return result.rows[0] ? mapQueueRow(result.rows[0]) : null;
    },

    async findOpenQueueForDoctor(
      clinicId: string,
      doctorId: string,
      queueDate: string,
    ): Promise<DailyQueue | null> {
      const result = await db.query<QueueRow>(
        `SELECT * FROM queues
         WHERE clinic_id = $1 AND doctor_id = $2 AND queue_date = $3 AND status = 'open'`,
        [clinicId, doctorId, queueDate],
      );
      return result.rows[0] ? mapQueueRow(result.rows[0]) : null;
    },

    async updateQueueStatus(params): Promise<DailyQueue | null> {
      return db.withTransaction(async (client) => {
        const existingRes = await client.query<QueueRow>(
          `SELECT * FROM queues WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.queueId, params.clinicId],
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          return null;
        }
        const updatedRes = await client.query<QueueRow>(
          `UPDATE queues
           SET status = $1, updated_at = NOW()
           WHERE id = $2 AND clinic_id = $3
           RETURNING *`,
          [params.status, params.queueId, params.clinicId],
        );
        const updated = mapQueueRow(updatedRes.rows[0]);
        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: params.queueId,
          queueEntryId: null,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'queue_status_changed',
          previousState: { status: existing.status },
          newState: { status: updated.status },
          reason: params.reason ?? null,
        });
        return updated;
      });
    },

    async updateDoctorAvailability(params): Promise<DailyQueue | null> {
      return db.withTransaction(async (client) => {
        const existingRes = await client.query<QueueRow>(
          `SELECT * FROM queues WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.queueId, params.clinicId],
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          return null;
        }
        const updatedRes = await client.query<QueueRow>(
          `UPDATE queues
           SET is_doctor_available = $1, updated_at = NOW()
           WHERE id = $2 AND clinic_id = $3
           RETURNING *`,
          [params.isDoctorAvailable, params.queueId, params.clinicId],
        );
        const updated = mapQueueRow(updatedRes.rows[0]);
        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: params.queueId,
          queueEntryId: null,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'doctor_availability_changed',
          previousState: { isDoctorAvailable: existing.is_doctor_available },
          newState: { isDoctorAvailable: updated.isDoctorAvailable },
          reason: params.reason ?? null,
        });
        return updated;
      });
    },

    async listEntriesByQueue(
      queueId: string,
      clinicId: string,
    ): Promise<QueueEntry[]> {
      const result = await db.query<QueueEntryRow>(
        `SELECT * FROM queue_entries
         WHERE queue_id = $1 AND clinic_id = $2
         ORDER BY priority_order DESC, eligible_at ASC NULLS LAST, token_number ASC`,
        [queueId, clinicId],
      );
      return result.rows.map(mapEntryRow);
    },

    async findEntryByIdInClinic(
      entryId: string,
      clinicId: string,
    ): Promise<QueueEntry | null> {
      const result = await db.query<QueueEntryRow>(
        `SELECT * FROM queue_entries WHERE id = $1 AND clinic_id = $2`,
        [entryId, clinicId],
      );
      return result.rows[0] ? mapEntryRow(result.rows[0]) : null;
    },

    async findEntryByAccessTokenHash(
      tokenHash: string,
    ): Promise<QueueEntry | null> {
      const result = await db.query<QueueEntryRow>(
        `SELECT * FROM queue_entries WHERE patient_access_token_hash = $1`,
        [tokenHash],
      );
      return result.rows[0] ? mapEntryRow(result.rows[0]) : null;
    },

    async registerEntryWithToken(
      params: RegisterEntryParams,
    ): Promise<RegisterEntryResult> {
      return db.withTransaction(async (client) => {
        // Lock the daily queue row so concurrent registrations serialize token allocation.
        const queueRes = await client.query<QueueRow>(
          `SELECT * FROM queues
           WHERE id = $1 AND clinic_id = $2
           FOR UPDATE`,
          [params.queueId, params.clinicId],
        );
        const queue = queueRes.rows[0];
        if (!queue) {
          throw notFoundError('Queue');
        }

        // Check idempotency key before incrementing token number so retries do not burn tokens.
        if (params.idempotencyKey) {
          const existingRes = await client.query<QueueEntryRow>(
            `SELECT * FROM queue_entries
             WHERE queue_id = $1 AND idempotency_key = $2`,
            [params.queueId, params.idempotencyKey],
          );
          if (existingRes.rows[0]) {
            return {
              entry: mapEntryRow(existingRes.rows[0]),
              patientAccessToken: null,
              replayed: true,
              paymentConfirmation: null,
            };
          }
        }

        if (queue.status !== 'open') {
          throw conflictError(
            `Queue is currently '${queue.status}' and is not accepting new registrations`,
          );
        }

        const seqRes = await client.query<{
          last_token_number: number;
          token_prefix: string;
        }>(
          `UPDATE queues
           SET last_token_number = last_token_number + 1, updated_at = NOW()
           WHERE id = $1 AND clinic_id = $2
           RETURNING last_token_number, token_prefix`,
          [params.queueId, params.clinicId],
        );
        const tokenNumber = seqRes.rows[0].last_token_number;
        const tokenCode = formatTokenCode(seqRes.rows[0].token_prefix, tokenNumber);

        const eligibilityStatus = deriveEligibilityStatus(
          params.arrivalStatus,
          params.paymentStatus,
          'waiting',
        );
        const { rawToken, tokenHash } = generatePatientAccessToken();

        const inserted = await client.query<QueueEntryRow>(
          `INSERT INTO queue_entries (
             queue_id, clinic_id, doctor_id, token_number, token_code, source,
             patient_display_name, patient_phone, patient_access_token_hash,
             idempotency_key, arrival_status, payment_status,
             eligibility_status, consultation_status, eligible_at,
             created_by_user_id
           )
           VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, $8, $9,
             $10, $11, $12,
             $13, 'waiting', CASE WHEN $13 = 'eligible' THEN NOW() ELSE NULL END,
             $14
           )
           RETURNING *`,
          [
            params.queueId,
            params.clinicId,
            params.doctorId,
            tokenNumber,
            tokenCode,
            params.source,
            params.patientDisplayName,
            params.patientPhone,
            tokenHash,
            params.idempotencyKey,
            params.arrivalStatus,
            params.paymentStatus,
            eligibilityStatus,
            params.actorUserId,
          ],
        );

        const entry = mapEntryRow(inserted.rows[0]);

        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: params.queueId,
          queueEntryId: entry.id,
          actorUserId: params.actorUserId,
          actorType: params.actorType,
          eventType:
            params.source === 'walk_in'
              ? 'entry_registered_walk_in'
              : 'entry_registered_qr',
          newState: {
            tokenCode: entry.tokenCode,
            source: entry.source,
            arrivalStatus: entry.arrivalStatus,
            paymentStatus: params.recordSeparatePaymentConfirmation
              ? 'pending'
              : entry.paymentStatus,
            eligibilityStatus: params.recordSeparatePaymentConfirmation
              ? 'pending'
              : entry.eligibilityStatus,
            consultationStatus: entry.consultationStatus,
          },
        });

        let paymentConfirmation: PaymentConfirmation | null = null;
        if (
          params.recordSeparatePaymentConfirmation &&
          params.actorUserId &&
          params.paymentStatus === 'confirmed'
        ) {
          const payRes = await client.query<PaymentConfirmationRow>(
            `INSERT INTO payment_confirmations (
               clinic_id, queue_entry_id, confirmed_by_user_id, note
             )
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [
              params.clinicId,
              entry.id,
              params.actorUserId,
              params.paymentConfirmationNote ?? null,
            ],
          );
          paymentConfirmation = mapPaymentRow(payRes.rows[0]);

          await appendEvent(client, {
            clinicId: params.clinicId,
            queueId: params.queueId,
            queueEntryId: entry.id,
            actorUserId: params.actorUserId,
            actorType: 'staff',
            eventType: 'payment_confirmed',
            previousState: { paymentStatus: 'pending' },
            newState: {
              paymentStatus: 'confirmed',
              eligibilityStatus: entry.eligibilityStatus,
            },
            reason: params.paymentConfirmationNote ?? null,
          });
        }

        if (entry.eligibilityStatus === 'eligible') {
          await appendEvent(client, {
            clinicId: params.clinicId,
            queueId: params.queueId,
            queueEntryId: entry.id,
            actorUserId: params.actorUserId,
            actorType: params.actorType,
            eventType: 'became_eligible',
            newState: {
              eligibilityStatus: 'eligible',
              eligibleAt: entry.eligibleAt,
            },
          });
        }

        return {
          entry,
          patientAccessToken: rawToken,
          replayed: false,
          paymentConfirmation,
        };
      });
    },

    async confirmArrival(params): Promise<QueueEntry> {
      return db.withTransaction(async (client) => {
        const res = await client.query<QueueEntryRow>(
          `SELECT * FROM queue_entries WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.entryId, params.clinicId],
        );
        const existing = res.rows[0];
        if (!existing) {
          throw notFoundError('Queue entry');
        }
        if (existing.arrival_status === 'arrived') {
          throw conflictError('Arrival has already been confirmed for this token');
        }
        if (
          existing.consultation_status === 'completed' ||
          existing.consultation_status === 'cancelled' ||
          existing.consultation_status === 'no_show'
        ) {
          throw conflictError('Cannot confirm arrival for a closed queue entry');
        }

        const nextEligibility = deriveEligibilityStatus(
          'arrived',
          existing.payment_status,
          existing.consultation_status,
        );
        const updatedRes = await client.query<QueueEntryRow>(
          `UPDATE queue_entries
           SET arrival_status = 'arrived',
               eligibility_status = $1,
               eligible_at = CASE
                 WHEN $1 = 'eligible' AND eligible_at IS NULL THEN NOW()
                 ELSE eligible_at
               END,
               updated_at = NOW()
           WHERE id = $2 AND clinic_id = $3
           RETURNING *`,
          [nextEligibility, params.entryId, params.clinicId],
        );
        const updated = mapEntryRow(updatedRes.rows[0]);

        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: updated.queueId,
          queueEntryId: updated.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'arrival_confirmed',
          previousState: {
            arrivalStatus: existing.arrival_status,
            eligibilityStatus: existing.eligibility_status,
          },
          newState: {
            arrivalStatus: updated.arrivalStatus,
            eligibilityStatus: updated.eligibilityStatus,
          },
          reason: params.reason ?? null,
        });

        if (
          existing.eligibility_status !== 'eligible' &&
          updated.eligibilityStatus === 'eligible'
        ) {
          await appendEvent(client, {
            clinicId: params.clinicId,
            queueId: updated.queueId,
            queueEntryId: updated.id,
            actorUserId: params.actorUserId,
            actorType: 'staff',
            eventType: 'became_eligible',
            newState: {
              eligibilityStatus: 'eligible',
              eligibleAt: updated.eligibleAt,
            },
          });
        }

        return updated;
      });
    },

    async confirmPayment(params): Promise<{
      entry: QueueEntry;
      paymentConfirmation: PaymentConfirmation;
    }> {
      return db.withTransaction(async (client) => {
        const res = await client.query<QueueEntryRow>(
          `SELECT * FROM queue_entries WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.entryId, params.clinicId],
        );
        const existing = res.rows[0];
        if (!existing) {
          throw notFoundError('Queue entry');
        }
        if (existing.payment_status === 'confirmed') {
          throw conflictError('Payment confirmation has already been recorded');
        }
        if (existing.payment_status === 'not_required') {
          throw conflictError('Payment confirmation is not required for this entry');
        }
        if (
          existing.consultation_status === 'completed' ||
          existing.consultation_status === 'cancelled' ||
          existing.consultation_status === 'no_show'
        ) {
          throw conflictError('Cannot confirm payment for a closed queue entry');
        }

        const payRes = await client.query<PaymentConfirmationRow>(
          `INSERT INTO payment_confirmations (
             clinic_id, queue_entry_id, confirmed_by_user_id, note
           )
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [params.clinicId, params.entryId, params.actorUserId, params.note ?? null],
        );
        const paymentConfirmation = mapPaymentRow(payRes.rows[0]);

        const nextEligibility = deriveEligibilityStatus(
          existing.arrival_status,
          'confirmed',
          existing.consultation_status,
        );
        const updatedRes = await client.query<QueueEntryRow>(
          `UPDATE queue_entries
           SET payment_status = 'confirmed',
               eligibility_status = $1,
               eligible_at = CASE
                 WHEN $1 = 'eligible' AND eligible_at IS NULL THEN NOW()
                 ELSE eligible_at
               END,
               updated_at = NOW()
           WHERE id = $2 AND clinic_id = $3
           RETURNING *`,
          [nextEligibility, params.entryId, params.clinicId],
        );
        const updated = mapEntryRow(updatedRes.rows[0]);

        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: updated.queueId,
          queueEntryId: updated.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'payment_confirmed',
          previousState: {
            paymentStatus: existing.payment_status,
            eligibilityStatus: existing.eligibility_status,
          },
          newState: {
            paymentStatus: updated.paymentStatus,
            eligibilityStatus: updated.eligibilityStatus,
          },
          reason: params.note ?? null,
        });

        if (
          existing.eligibility_status !== 'eligible' &&
          updated.eligibilityStatus === 'eligible'
        ) {
          await appendEvent(client, {
            clinicId: params.clinicId,
            queueId: updated.queueId,
            queueEntryId: updated.id,
            actorUserId: params.actorUserId,
            actorType: 'staff',
            eventType: 'became_eligible',
            newState: {
              eligibilityStatus: 'eligible',
              eligibleAt: updated.eligibleAt,
            },
          });
        }

        return { entry: updated, paymentConfirmation };
      });
    },

    async callNextEligible(params): Promise<QueueEntry> {
      return db.withTransaction(async (client) => {
        const queueRes = await client.query<QueueRow>(
          `SELECT * FROM queues WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.queueId, params.clinicId],
        );
        const queue = queueRes.rows[0];
        if (!queue) {
          throw notFoundError('Queue');
        }
        if (queue.status !== 'open') {
          throw conflictError(`Cannot call next patient while queue is '${queue.status}'`);
        }
        if (!queue.is_doctor_available) {
          throw conflictError('Doctor is currently marked unavailable');
        }

        const activeRes = await client.query<{ token_code: string; consultation_status: string }>(
          `SELECT token_code, consultation_status FROM queue_entries
           WHERE queue_id = $1 AND clinic_id = $2
             AND consultation_status IN ('called', 'in_consultation')
           LIMIT 1`,
          [params.queueId, params.clinicId],
        );
        if (activeRes.rows[0]) {
          throw conflictError(
            `Token ${activeRes.rows[0].token_code} is already '${activeRes.rows[0].consultation_status}'. Complete or update it first.`,
          );
        }

        const nextRes = await client.query<QueueEntryRow>(
          `SELECT * FROM queue_entries
           WHERE queue_id = $1 AND clinic_id = $2
             AND eligibility_status = 'eligible'
             AND consultation_status = 'waiting'
           ORDER BY priority_order DESC, eligible_at ASC, token_number ASC
           LIMIT 1
           FOR UPDATE SKIP LOCKED`,
          [params.queueId, params.clinicId],
        );
        const nextRow = nextRes.rows[0];
        if (!nextRow) {
          throw notFoundError('Eligible waiting patient');
        }

        const updatedRes = await client.query<QueueEntryRow>(
          `UPDATE queue_entries
           SET consultation_status = 'called',
               called_at = NOW(),
               updated_at = NOW()
           WHERE id = $1 AND clinic_id = $2
           RETURNING *`,
          [nextRow.id, params.clinicId],
        );
        const updated = mapEntryRow(updatedRes.rows[0]);

        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: updated.queueId,
          queueEntryId: updated.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'patient_called',
          previousState: { consultationStatus: nextRow.consultation_status },
          newState: {
            consultationStatus: 'called',
            calledAt: updated.calledAt,
          },
        });

        return updated;
      });
    },

    async transitionConsultation(params): Promise<QueueEntry> {
      return db.withTransaction(async (client) => {
        const res = await client.query<QueueEntryRow>(
          `SELECT * FROM queue_entries WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.entryId, params.clinicId],
        );
        const existing = res.rows[0];
        if (!existing) {
          throw notFoundError('Queue entry');
        }

        assertCanTransitionConsultation(
          existing.consultation_status,
          params.toStatus,
        );

        if (params.toStatus === 'in_consultation') {
          if (existing.eligibility_status !== 'eligible') {
            throw conflictError(
              'Only eligible patients may start consultation',
            );
          }
          const queueRes = await client.query<{ is_doctor_available: boolean }>(
            `SELECT is_doctor_available FROM queues WHERE id = $1 AND clinic_id = $2`,
            [existing.queue_id, params.clinicId],
          );
          if (queueRes.rows[0] && !queueRes.rows[0].is_doctor_available) {
            throw conflictError('Doctor is currently marked unavailable');
          }
        }

        const nextEligibility =
          params.toStatus === 'cancelled' || params.toStatus === 'no_show'
            ? 'removed'
            : params.toStatus === 'completed'
              ? 'removed'
              : existing.eligibility_status;

        const updatedRes = await client.query<QueueEntryRow>(
          `UPDATE queue_entries
           SET consultation_status = $1,
               eligibility_status = $2,
               consultation_started_at = CASE
                 WHEN $1 = 'in_consultation' THEN NOW()
                 ELSE consultation_started_at
               END,
               consultation_completed_at = CASE
                 WHEN $1 = 'completed' THEN NOW()
                 ELSE consultation_completed_at
               END,
               ended_at = CASE
                 WHEN $1 IN ('cancelled', 'no_show') THEN NOW()
                 ELSE ended_at
               END,
               updated_at = NOW()
           WHERE id = $3 AND clinic_id = $4
           RETURNING *`,
          [params.toStatus, nextEligibility, params.entryId, params.clinicId],
        );
        const updated = mapEntryRow(updatedRes.rows[0]);

        const eventTypeMap = {
          in_consultation: 'consultation_started',
          completed: 'consultation_completed',
          cancelled: 'entry_cancelled',
          no_show: 'entry_no_show',
        } as const;

        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: updated.queueId,
          queueEntryId: updated.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: eventTypeMap[params.toStatus],
          previousState: {
            consultationStatus: existing.consultation_status,
            eligibilityStatus: existing.eligibility_status,
          },
          newState: {
            consultationStatus: updated.consultationStatus,
            eligibilityStatus: updated.eligibilityStatus,
          },
          reason: params.reason ?? null,
        });

        return updated;
      });
    },

    async overrideEntry(params): Promise<QueueEntry> {
      return db.withTransaction(async (client) => {
        const res = await client.query<QueueEntryRow>(
          `SELECT * FROM queue_entries WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.entryId, params.clinicId],
        );
        const existing = res.rows[0];
        if (!existing) {
          throw notFoundError('Queue entry');
        }

        const nextPriority =
          params.priorityOrder !== undefined
            ? params.priorityOrder
            : existing.priority_order;
        const nextStatus =
          params.consultationStatus !== undefined
            ? params.consultationStatus
            : existing.consultation_status;
        const nextEligibility = deriveEligibilityStatus(
          existing.arrival_status,
          existing.payment_status,
          nextStatus,
        );

        const updatedRes = await client.query<QueueEntryRow>(
          `UPDATE queue_entries
           SET priority_order = $1,
               consultation_status = $2,
               eligibility_status = $3,
               eligible_at = CASE
                 WHEN $3 = 'eligible' AND eligible_at IS NULL THEN NOW()
                 ELSE eligible_at
               END,
               is_ml_reliable = FALSE,
               updated_at = NOW()
           WHERE id = $4 AND clinic_id = $5
           RETURNING *`,
          [
            nextPriority,
            nextStatus,
            nextEligibility,
            params.entryId,
            params.clinicId,
          ],
        );
        const updated = mapEntryRow(updatedRes.rows[0]);

        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: updated.queueId,
          queueEntryId: updated.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'entry_overridden',
          previousState: {
            priorityOrder: existing.priority_order,
            consultationStatus: existing.consultation_status,
            eligibilityStatus: existing.eligibility_status,
          },
          newState: {
            priorityOrder: updated.priorityOrder,
            consultationStatus: updated.consultationStatus,
            eligibilityStatus: updated.eligibilityStatus,
          },
          reason: params.reason,
          isMlReliable: false,
        });

        return updated;
      });
    },

    async correctTimestamp(params): Promise<QueueEntry> {
      return db.withTransaction(async (client) => {
        const res = await client.query<QueueEntryRow>(
          `SELECT * FROM queue_entries WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
          [params.entryId, params.clinicId],
        );
        const existing = res.rows[0];
        if (!existing) {
          throw notFoundError('Queue entry');
        }

        const column = TIMESTAMP_COLUMN_MAP[params.field];
        const rawPrevious = existing[column];
        const previousIso = rawPrevious ? toIso(rawPrevious) : null;

        const updatedRes = await client.query<QueueEntryRow>(
          `UPDATE queue_entries
           SET ${column} = $1::timestamptz,
               is_ml_reliable = FALSE,
               updated_at = NOW()
           WHERE id = $2 AND clinic_id = $3
           RETURNING *`,
          [params.correctedAt, params.entryId, params.clinicId],
        );
        const updated = mapEntryRow(updatedRes.rows[0]);

        // Preserve original timestamp inside the append-only audit event.
        await appendEvent(client, {
          clinicId: params.clinicId,
          queueId: updated.queueId,
          queueEntryId: updated.id,
          actorUserId: params.actorUserId,
          actorType: 'staff',
          eventType: 'timestamp_corrected',
          previousState: { [params.field]: previousIso },
          newState: { [params.field]: params.correctedAt },
          reason: params.reason,
          isMlReliable: false,
        });

        return updated;
      });
    },

    async listEventsByQueue(
      queueId: string,
      clinicId: string,
    ): Promise<QueueEvent[]> {
      const result = await db.query<QueueEventRow>(
        `SELECT * FROM queue_events
         WHERE queue_id = $1 AND clinic_id = $2
         ORDER BY recorded_at DESC`,
        [queueId, clinicId],
      );
      return result.rows.map(mapEventRow);
    },

    async listEventsByEntry(
      entryId: string,
      clinicId: string,
    ): Promise<QueueEvent[]> {
      const result = await db.query<QueueEventRow>(
        `SELECT * FROM queue_events
         WHERE queue_entry_id = $1 AND clinic_id = $2
         ORDER BY recorded_at ASC`,
        [entryId, clinicId],
      );
      return result.rows.map(mapEventRow);
    },
  };
}
