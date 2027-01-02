import type { AuthContext } from '../auth/auth.types.js';
import type { ClinicsRepository } from '../clinics/clinics.repository.js';
import type { DepartmentsRepository } from '../departments/departments.repository.js';
import type { DoctorsRepository } from '../doctors/doctors.repository.js';
import {
  conflictError,
  forbiddenError,
  notFoundError,
} from '../../utils/errors.js';
import type { QueuesRepository } from './queues.repository.js';
import {
  buildWaitEstimate,
  enrichQueueEntries,
  getPatientStatusMessage,
} from './queueState.js';
import { getClinicLocalDate, hashPatientAccessToken } from './tokens.js';
import type {
  CorrectTimestampInput,
  DailyQueue,
  EnrichedQueueEntry,
  OpenQueueInput,
  OverrideEntryInput,
  QrSelfRegisterInput,
  QueueEntry,
  QueueEvent,
  RegisterWalkInInput,
  UpdateDoctorAvailabilityInput,
  UpdateQueueStatusInput,
} from './queues.types.js';

export const PAYMENT_FEE_NOTICE =
  'Consultation fee is payable directly at the clinic reception counter.';

function assertDoctorOwnsQueue(auth: AuthContext, queueDoctorId: string): void {
  if (auth.role === 'doctor') {
    if (!auth.doctorId || auth.doctorId !== queueDoctorId) {
      throw forbiddenError('Doctors may only access or act on their own assigned queue');
    }
  }
}

export interface QueueSnapshot {
  queue: DailyQueue;
  doctor: {
    doctorId: string;
    fullName: string;
    specialty: string | null;
    departmentId: string | null;
    departmentName: string | null;
    roomLabel: string | null;
    defaultConsultDurationMinutes: number;
    consultationFeeDisplay: number | null;
  };
  clinicPolicy: {
    requirePaymentConfirmWalkin: boolean;
    paymentNotice: string;
  };
  activeEntry: EnrichedQueueEntry | null;
  eligibleWaiting: EnrichedQueueEntry[];
  pendingConfirmation: EnrichedQueueEntry[];
  endedEntries: EnrichedQueueEntry[];
  overdueAlerts: EnrichedQueueEntry[];
  summary: {
    eligibleWaitingCount: number;
    pendingConfirmationCount: number;
    completedCount: number;
    cancelledCount: number;
    noShowCount: number;
  };
  estimateSource: 'deterministic_baseline';
  snapshotAt: string;
}

export function createQueuesService(
  queuesRepo: QueuesRepository,
  clinicsRepo: ClinicsRepository,
  doctorsRepo: DoctorsRepository,
  departmentsRepo: DepartmentsRepository,
) {
  async function getClinicOrThrow(clinicId: string) {
    const clinic = await clinicsRepo.findById(clinicId);
    if (!clinic) {
      throw notFoundError('Clinic');
    }
    return clinic;
  }

  async function buildSnapshot(
    queue: DailyQueue,
    clinicId: string,
  ): Promise<QueueSnapshot> {
    const [clinic, doctor, entries] = await Promise.all([
      getClinicOrThrow(clinicId),
      doctorsRepo.findByDoctorInClinic(queue.doctorId, clinicId),
      queuesRepo.listEntriesByQueue(queue.id, clinicId),
    ]);
    if (!doctor) {
      throw notFoundError('Doctor');
    }

    const department = doctor.departmentId
      ? await departmentsRepo.findByIdInClinic(doctor.departmentId, clinicId)
      : null;

    const now = new Date();
    const enriched = enrichQueueEntries(
      entries,
      doctor.defaultConsultDurationMinutes,
      now,
    );

    const activeEntry =
      enriched.find(
        (entry) =>
          entry.consultationStatus === 'in_consultation' ||
          entry.consultationStatus === 'called',
      ) ?? null;

    const eligibleWaiting = enriched
      .filter(
        (entry) =>
          entry.eligibilityStatus === 'eligible' &&
          entry.consultationStatus === 'waiting',
      )
      .sort((a, b) => (a.queuePosition ?? 9999) - (b.queuePosition ?? 9999));

    const pendingConfirmation = enriched.filter(
      (entry) =>
        entry.eligibilityStatus === 'pending' &&
        entry.consultationStatus === 'waiting',
    );

    const endedEntries = enriched.filter(
      (entry) =>
        entry.consultationStatus === 'completed' ||
        entry.consultationStatus === 'cancelled' ||
        entry.consultationStatus === 'no_show',
    );

    const overdueAlerts = enriched.filter((entry) => entry.isOverdue);

    return {
      queue,
      doctor: {
        doctorId: doctor.doctorId,
        fullName: doctor.fullName,
        specialty: doctor.specialty,
        departmentId: doctor.departmentId,
        departmentName: department?.name ?? null,
        roomLabel: doctor.roomLabel,
        defaultConsultDurationMinutes: doctor.defaultConsultDurationMinutes,
        consultationFeeDisplay: doctor.consultationFeeDisplay,
      },
      clinicPolicy: {
        requirePaymentConfirmWalkin: clinic.requirePaymentConfirmWalkin,
        paymentNotice: PAYMENT_FEE_NOTICE,
      },
      activeEntry,
      eligibleWaiting,
      pendingConfirmation,
      endedEntries,
      overdueAlerts,
      summary: {
        eligibleWaitingCount: eligibleWaiting.length,
        pendingConfirmationCount: pendingConfirmation.length,
        completedCount: endedEntries.filter(
          (e) => e.consultationStatus === 'completed',
        ).length,
        cancelledCount: endedEntries.filter(
          (e) => e.consultationStatus === 'cancelled',
        ).length,
        noShowCount: endedEntries.filter(
          (e) => e.consultationStatus === 'no_show',
        ).length,
      },
      estimateSource: 'deterministic_baseline',
      snapshotAt: now.toISOString(),
    };
  }

  return {
    async listQueues(
      auth: AuthContext,
      filters: { date?: string; doctorId?: string },
    ): Promise<DailyQueue[]> {
      if (auth.role === 'doctor') {
        if (!auth.doctorId) {
          return [];
        }
        if (filters.doctorId && filters.doctorId !== auth.doctorId) {
          throw forbiddenError('Doctors may only view their own queues');
        }
        return queuesRepo.listQueuesByClinic(
          auth.clinicId,
          filters.date,
          auth.doctorId,
        );
      }
      return queuesRepo.listQueuesByClinic(
        auth.clinicId,
        filters.date,
        filters.doctorId,
      );
    },

    async openQueue(
      auth: AuthContext,
      input: OpenQueueInput,
    ): Promise<{ queue: DailyQueue; created: boolean }> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError(
          'Only administrators or receptionists can open daily queues',
        );
      }
      const [clinic, doctor] = await Promise.all([
        getClinicOrThrow(auth.clinicId),
        doctorsRepo.findByDoctorInClinic(input.doctorId, auth.clinicId),
      ]);
      if (!doctor || !doctor.isActive) {
        throw notFoundError('Doctor');
      }
      const queueDate = input.queueDate ?? getClinicLocalDate(clinic.timezone);
      return queuesRepo.findOrCreateDailyQueue({
        clinicId: auth.clinicId,
        doctorId: input.doctorId,
        queueDate,
        tokenPrefix: input.tokenPrefix,
        actorUserId: auth.userId,
      });
    },

    async getQueueSnapshot(
      auth: AuthContext,
      queueId: string,
    ): Promise<QueueSnapshot> {
      const queue = await queuesRepo.findQueueByIdInClinic(queueId, auth.clinicId);
      if (!queue) {
        throw notFoundError('Queue');
      }
      assertDoctorOwnsQueue(auth, queue.doctorId);
      return buildSnapshot(queue, auth.clinicId);
    },

    async updateQueueStatus(
      auth: AuthContext,
      queueId: string,
      input: UpdateQueueStatusInput,
    ): Promise<DailyQueue> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only administrators or receptionists can change queue status');
      }
      const updated = await queuesRepo.updateQueueStatus({
        queueId,
        clinicId: auth.clinicId,
        status: input.status,
        actorUserId: auth.userId,
        reason: input.reason,
      });
      if (!updated) {
        throw notFoundError('Queue');
      }
      return updated;
    },

    async updateDoctorAvailability(
      auth: AuthContext,
      queueId: string,
      input: UpdateDoctorAvailabilityInput,
    ): Promise<DailyQueue> {
      const queue = await queuesRepo.findQueueByIdInClinic(queueId, auth.clinicId);
      if (!queue) {
        throw notFoundError('Queue');
      }
      assertDoctorOwnsQueue(auth, queue.doctorId);
      const updated = await queuesRepo.updateDoctorAvailability({
        queueId,
        clinicId: auth.clinicId,
        isDoctorAvailable: input.isDoctorAvailable,
        actorUserId: auth.userId,
        reason: input.reason,
      });
      if (!updated) {
        throw notFoundError('Queue');
      }
      return updated;
    },

    async registerWalkIn(
      auth: AuthContext,
      queueId: string,
      input: RegisterWalkInInput,
    ) {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can register walk-in patients');
      }
      const [clinic, queue] = await Promise.all([
        getClinicOrThrow(auth.clinicId),
        queuesRepo.findQueueByIdInClinic(queueId, auth.clinicId),
      ]);
      if (!queue) {
        throw notFoundError('Queue');
      }

      const requiresPayment = clinic.requirePaymentConfirmWalkin;
      const paymentStatus = !requiresPayment
        ? 'not_required'
        : input.paymentConfirmed
          ? 'confirmed'
          : 'pending';

      const result = await queuesRepo.registerEntryWithToken({
        queueId: queue.id,
        clinicId: auth.clinicId,
        doctorId: queue.doctorId,
        source: 'walk_in',
        patientDisplayName: input.patientDisplayName,
        patientPhone: input.patientPhone ?? null,
        arrivalStatus: 'arrived',
        paymentStatus,
        idempotencyKey: input.idempotencyKey ?? null,
        actorUserId: auth.userId,
        actorType: 'staff',
        paymentConfirmationNote: input.paymentNote ?? null,
        recordSeparatePaymentConfirmation:
          requiresPayment && input.paymentConfirmed === true,
      });

      const snapshot = await buildSnapshot(queue, auth.clinicId);
      const enriched =
        snapshot.eligibleWaiting.find((e) => e.id === result.entry.id) ??
        snapshot.pendingConfirmation.find((e) => e.id === result.entry.id) ??
        null;

      return {
        entry: enriched ?? result.entry,
        patientAccessToken: result.patientAccessToken,
        statusPath: result.patientAccessToken
          ? `/status/${result.patientAccessToken}`
          : null,
        replayed: result.replayed,
        paymentConfirmation: result.paymentConfirmation,
        paymentNotice: PAYMENT_FEE_NOTICE,
      };
    },

    async getPublicClinicInfo(clinicSlug: string) {
      const clinic = await clinicsRepo.findBySlug(clinicSlug);
      if (!clinic) {
        throw notFoundError('Clinic');
      }
      const today = getClinicLocalDate(clinic.timezone);
      const queues = await queuesRepo.listQueuesByClinic(clinic.id, today);
      const doctors = await doctorsRepo.listByClinic(clinic.id);
      const departments = await departmentsRepo.listByClinic(clinic.id);

      const doctorMap = new Map(doctors.map((d) => [d.doctorId, d]));
      const deptMap = new Map(departments.map((d) => [d.id, d.name]));

      const openQueues = queues
        .filter((q) => q.status === 'open')
        .map((q) => {
          const doc = doctorMap.get(q.doctorId);
          return {
            queueId: q.id,
            doctorId: q.doctorId,
            doctorName: doc?.fullName ?? 'Doctor',
            specialty: doc?.specialty ?? null,
            departmentName: doc?.departmentId
              ? deptMap.get(doc.departmentId) ?? null
              : null,
            roomLabel: doc?.roomLabel ?? null,
            consultationFeeDisplay: doc?.consultationFeeDisplay ?? null,
            isDoctorAvailable: q.isDoctorAvailable,
            tokenPrefix: q.tokenPrefix,
          };
        });

      return {
        clinic: {
          name: clinic.name,
          slug: clinic.slug,
          facilityType: clinic.facilityType,
          address: clinic.address,
          requirePaymentConfirmWalkin: clinic.requirePaymentConfirmWalkin,
          paymentNotice: PAYMENT_FEE_NOTICE,
        },
        date: today,
        openQueues,
      };
    },

    async registerQrWalkIn(clinicSlug: string, input: QrSelfRegisterInput) {
      const clinic = await clinicsRepo.findBySlug(clinicSlug);
      if (!clinic) {
        throw notFoundError('Clinic');
      }
      const today = getClinicLocalDate(clinic.timezone);
      const queue = await queuesRepo.findOpenQueueForDoctor(
        clinic.id,
        input.doctorId,
        today,
      );
      if (!queue) {
        throw conflictError(
          'No open queue is currently accepting QR walk-in registrations for this doctor',
        );
      }

      const doctor = await doctorsRepo.findByDoctorInClinic(
        input.doctorId,
        clinic.id,
      );
      if (!doctor || !doctor.isActive) {
        throw notFoundError('Doctor');
      }

      const paymentStatus = clinic.requirePaymentConfirmWalkin
        ? 'pending'
        : 'not_required';

      const result = await queuesRepo.registerEntryWithToken({
        queueId: queue.id,
        clinicId: clinic.id,
        doctorId: input.doctorId,
        source: 'qr_walk_in',
        patientDisplayName: input.patientDisplayName,
        patientPhone: input.patientPhone ?? null,
        // Physical in-clinic QR walk-in; if payment confirmation is required it stays pending.
        arrivalStatus: 'arrived',
        paymentStatus,
        idempotencyKey: input.idempotencyKey ?? null,
        actorUserId: null,
        actorType: 'patient_qr',
      });

      const entries = await queuesRepo.listEntriesByQueue(queue.id, clinic.id);
      const now = new Date();
      const enriched = enrichQueueEntries(
        entries,
        doctor.defaultConsultDurationMinutes,
        now,
      ).find((item) => item.id === result.entry.id);

      const waitEstimate =
        enriched && enriched.estimatedWaitMinutes !== null
          ? buildWaitEstimate(enriched.estimatedWaitMinutes, now)
          : null;

      return {
        tokenCode: result.entry.tokenCode,
        clinicName: clinic.name,
        doctorName: doctor.fullName,
        arrivalStatus: result.entry.arrivalStatus,
        paymentStatus: result.entry.paymentStatus,
        eligibilityStatus: result.entry.eligibilityStatus,
        consultationStatus: result.entry.consultationStatus,
        queuePosition: enriched?.queuePosition ?? null,
        eligiblePeopleAhead: enriched?.eligiblePeopleAhead ?? null,
        waitEstimate,
        statusMessage: getPatientStatusMessage(result.entry),
        paymentNotice: PAYMENT_FEE_NOTICE,
        // Returned once on creation; never replayed for duplicate idempotency hits.
        patientAccessToken: result.patientAccessToken,
        statusPath: result.patientAccessToken
          ? `/status/${result.patientAccessToken}`
          : null,
        replayed: result.replayed,
      };
    },

    async getPatientStatusByToken(rawToken: string) {
      if (!rawToken || rawToken.length < 16) {
        throw notFoundError('Queue token');
      }
      const tokenHash = hashPatientAccessToken(rawToken);
      const entry = await queuesRepo.findEntryByAccessTokenHash(tokenHash);
      if (!entry) {
        throw notFoundError('Queue token');
      }

      const [clinic, doctor, entries] = await Promise.all([
        clinicsRepo.findById(entry.clinicId),
        doctorsRepo.findByDoctorInClinic(entry.doctorId, entry.clinicId),
        queuesRepo.listEntriesByQueue(entry.queueId, entry.clinicId),
      ]);
      const department =
        doctor?.departmentId
          ? await departmentsRepo.findByIdInClinic(
              doctor.departmentId,
              entry.clinicId,
            )
          : null;

      const now = new Date();
      const duration = doctor?.defaultConsultDurationMinutes ?? 15;
      const enriched = enrichQueueEntries(entries, duration, now).find(
        (item) => item.id === entry.id,
      );

      const waitEstimate =
        enriched && enriched.estimatedWaitMinutes !== null
          ? buildWaitEstimate(enriched.estimatedWaitMinutes, now)
          : null;

      // Return ONLY this patient's own safe status — no other patient data or sequential DB IDs.
      return {
        tokenCode: entry.tokenCode,
        clinicName: clinic?.name ?? 'Clinic',
        doctorName: doctor?.fullName ?? 'Doctor',
        departmentName: department?.name ?? null,
        roomLabel: doctor?.roomLabel ?? null,
        source: entry.source,
        arrivalStatus: entry.arrivalStatus,
        paymentStatus: entry.paymentStatus,
        eligibilityStatus: entry.eligibilityStatus,
        consultationStatus: entry.consultationStatus,
        queuePosition: enriched?.queuePosition ?? null,
        eligiblePeopleAhead: enriched?.eligiblePeopleAhead ?? null,
        waitEstimate,
        statusMessage: getPatientStatusMessage(entry),
        paymentNotice: PAYMENT_FEE_NOTICE,
        lastUpdatedAt: entry.updatedAt,
        checkedAt: now.toISOString(),
      };
    },

    async confirmArrival(
      auth: AuthContext,
      entryId: string,
      reason?: string,
    ): Promise<QueueEntry> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can confirm arrival');
      }
      return queuesRepo.confirmArrival({
        entryId,
        clinicId: auth.clinicId,
        actorUserId: auth.userId,
        reason,
      });
    },

    async confirmPayment(
      auth: AuthContext,
      entryId: string,
      note?: string | null,
    ) {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can confirm payment receipt');
      }
      return queuesRepo.confirmPayment({
        entryId,
        clinicId: auth.clinicId,
        actorUserId: auth.userId,
        note,
      });
    },

    async callNext(auth: AuthContext, queueId: string): Promise<QueueEntry> {
      const queue = await queuesRepo.findQueueByIdInClinic(queueId, auth.clinicId);
      if (!queue) {
        throw notFoundError('Queue');
      }
      assertDoctorOwnsQueue(auth, queue.doctorId);
      return queuesRepo.callNextEligible({
        queueId,
        clinicId: auth.clinicId,
        actorUserId: auth.userId,
      });
    },

    async startConsultation(
      auth: AuthContext,
      entryId: string,
    ): Promise<QueueEntry> {
      const entry = await queuesRepo.findEntryByIdInClinic(entryId, auth.clinicId);
      if (!entry) {
        throw notFoundError('Queue entry');
      }
      assertDoctorOwnsQueue(auth, entry.doctorId);
      return queuesRepo.transitionConsultation({
        entryId,
        clinicId: auth.clinicId,
        toStatus: 'in_consultation',
        actorUserId: auth.userId,
      });
    },

    async completeConsultation(
      auth: AuthContext,
      entryId: string,
    ): Promise<QueueEntry> {
      const entry = await queuesRepo.findEntryByIdInClinic(entryId, auth.clinicId);
      if (!entry) {
        throw notFoundError('Queue entry');
      }
      assertDoctorOwnsQueue(auth, entry.doctorId);
      return queuesRepo.transitionConsultation({
        entryId,
        clinicId: auth.clinicId,
        toStatus: 'completed',
        actorUserId: auth.userId,
      });
    },

    async cancelEntry(
      auth: AuthContext,
      entryId: string,
      reason?: string,
    ): Promise<QueueEntry> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can cancel queue entries');
      }
      return queuesRepo.transitionConsultation({
        entryId,
        clinicId: auth.clinicId,
        toStatus: 'cancelled',
        actorUserId: auth.userId,
        reason,
      });
    },

    async markNoShow(
      auth: AuthContext,
      entryId: string,
      reason?: string,
    ): Promise<QueueEntry> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can mark no-shows');
      }
      return queuesRepo.transitionConsultation({
        entryId,
        clinicId: auth.clinicId,
        toStatus: 'no_show',
        actorUserId: auth.userId,
        reason,
      });
    },

    async overrideEntry(
      auth: AuthContext,
      entryId: string,
      input: OverrideEntryInput,
    ): Promise<QueueEntry> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can perform overrides');
      }
      return queuesRepo.overrideEntry({
        entryId,
        clinicId: auth.clinicId,
        actorUserId: auth.userId,
        priorityOrder: input.priorityOrder,
        consultationStatus: input.consultationStatus,
        reason: input.reason,
      });
    },

    async correctTimestamp(
      auth: AuthContext,
      entryId: string,
      input: CorrectTimestampInput,
    ): Promise<QueueEntry> {
      if (auth.role !== 'admin' && auth.role !== 'receptionist') {
        throw forbiddenError('Only receptionists or administrators can correct event timestamps');
      }
      return queuesRepo.correctTimestamp({
        entryId,
        clinicId: auth.clinicId,
        actorUserId: auth.userId,
        field: input.field,
        correctedAt: input.correctedAt,
        reason: input.reason,
      });
    },

    async listQueueEvents(
      auth: AuthContext,
      queueId: string,
    ): Promise<QueueEvent[]> {
      const queue = await queuesRepo.findQueueByIdInClinic(queueId, auth.clinicId);
      if (!queue) {
        throw notFoundError('Queue');
      }
      assertDoctorOwnsQueue(auth, queue.doctorId);
      return queuesRepo.listEventsByQueue(queueId, auth.clinicId);
    },

    async listEntryEvents(
      auth: AuthContext,
      entryId: string,
    ): Promise<QueueEvent[]> {
      const entry = await queuesRepo.findEntryByIdInClinic(entryId, auth.clinicId);
      if (!entry) {
        throw notFoundError('Queue entry');
      }
      assertDoctorOwnsQueue(auth, entry.doctorId);
      return queuesRepo.listEventsByEntry(entryId, auth.clinicId);
    },
  };
}
